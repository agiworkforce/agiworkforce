import * as vscode from 'vscode';
import { MODEL_LOCKED_HINT, getModelPickerOptionsForTier } from '../model-picker/modelConstants';
import {
  EFFORT_LABEL,
  EFFORT_DESCRIPTION,
  MODEL_PICKER_FILTER_IDS,
  MODEL_PICKER_FILTER_LABEL,
  REMOTE_CODE_LIMITS,
  PRODUCT_NAMES,
} from '@agiworkforce/types';
import {
  DEVELOPER_AGENT_MODES,
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_AUTO_MODE_DESCRIPTION,
  DEVELOPER_ASK_MODE_DESCRIPTION,
  DEVELOPER_REASONING_EFFORTS,
  DEVELOPER_CHILD_TASK_STATE_LABELS,
  type DeveloperAgentMode,
  type DeveloperReasoningEffort,
} from '@agiworkforce/local-runtime-contract';
import {
  agiCornerCssVars,
  agiMotionCssVars,
  agiVsCodeCssVars,
  cssVarsToString,
} from '@agiworkforce/design-tokens';
import {
  DEFAULT_CONTEXT_WARNING_PERCENT,
  type ComposerFollowUpBehavior,
} from '../../platform/config';
import {
  slashCommandForPanel,
  slashMenuEntries,
  SURFACE_MENU_ITEMS,
} from '../surfaces/surfaceMenu';
import {
  MAX_COMPOSER_ATTACHMENT_BATCH,
  MAX_COMPOSER_ATTACHMENT_BYTES,
  MAX_SEND_MESSAGE_CHARS,
  MAX_SESSION_GROUP_SELECTION,
  MAX_SEND_MESSAGE_REFERENCES,
  MAX_COMMAND_WORDS_CHARS,
  MAX_SIDE_QUESTION_CHARS,
  type SessionBinding,
} from '../../protocol/webviewMessages';
import { webviewStringsScript } from './webviewStrings';
import { currentLocale, t } from '../../l10n';
import { FILE_WRITE_TOOL_NAMES } from './turnChanges';
import {
  EDIT_AUTOMATICALLY_DETAIL,
  EDIT_AUTOMATICALLY_HINT,
  EDIT_AUTOMATICALLY_LABEL,
} from '../permissions/editAutomatically';

export function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getNonce(): string {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { randomBytes } = require('crypto') as typeof import('crypto');
  return randomBytes(24).toString('base64url');
}

function serializeForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</gu, '\\u003c')
    .replace(/\u2028/gu, '\\u2028')
    .replace(/\u2029/gu, '\\u2029');
}

// One line per row in the mode menu; the full rule for each posture stays in
// the row's tooltip and accessible description.
const DEVELOPER_MODE_HINT_KEYS = {
  plan: 'webview.mode.hint.plan',
  ask: 'webview.mode.hint.ask',
  auto: 'webview.mode.hint.auto',
  bypass: 'webview.mode.hint.bypass',
} as const satisfies Record<DeveloperAgentMode, string>;
const DEVELOPER_MODE_DESCRIPTIONS: Record<DeveloperAgentMode, string> = {
  plan: 'Generate a plan; no edits until approved',
  ask: DEVELOPER_ASK_MODE_DESCRIPTION,
  auto: DEVELOPER_AUTO_MODE_DESCRIPTION,
  bypass: 'Skip all approval prompts (dangerous)',
};

const DEVELOPER_MODE_ICONS: Record<DeveloperAgentMode, string> = {
  ask: 'shield',
  auto: 'play-circle',
  plan: 'tasklist',
  bypass: 'warning',
};

const developerModeOption = (mode: DeveloperAgentMode) => ({
  value: mode,
  label: DEVELOPER_AGENT_MODE_LABELS[mode],
  icon: DEVELOPER_MODE_ICONS[mode],
  description: t(DEVELOPER_MODE_HINT_KEYS[mode]),
  detail: DEVELOPER_MODE_DESCRIPTIONS[mode],
});
const developerModeOptions = () =>
  DEVELOPER_AGENT_MODES.flatMap((mode) =>
    mode === 'auto'
      ? [
          {
            value: 'edit-automatically',
            label: EDIT_AUTOMATICALLY_LABEL,
            icon: 'edit',
            description: EDIT_AUTOMATICALLY_HINT,
            detail: EDIT_AUTOMATICALLY_DETAIL,
          },
          developerModeOption(mode),
        ]
      : [developerModeOption(mode)],
  );

const DEVELOPER_EFFORT_OPTIONS = DEVELOPER_REASONING_EFFORTS.map((effort) => ({
  value: effort,
  label: EFFORT_LABEL[effort],
  description: EFFORT_DESCRIPTION[effort],
}));

// Surfaces the header toolbar already opens (history) or the menu's account
// block already offers, so the overflow menu does not list them twice. Settings
// stays: the header gear gives way in a narrow sidebar.
const TOOLBAR_SURFACE_IDS = new Set(['sessions', 'account']);
const WORK_SURFACE_IDS = new Set(['projects', 'artifacts', 'work']);
const PRODUCT_SURFACE_IDS = new Set(['settings', 'help']);
// Everything that shapes how AGI works waits behind one row, so a new surface joins it by itself.
const CUSTOMIZE_SURFACE_IDS = new Set(
  SURFACE_MENU_ITEMS.map((item) => item.id).filter(
    (id) =>
      !TOOLBAR_SURFACE_IDS.has(id) && !WORK_SURFACE_IDS.has(id) && !PRODUCT_SURFACE_IDS.has(id),
  ),
);

function surfaceMenuRows(ids: ReadonlySet<string>): string {
  return SURFACE_MENU_ITEMS.filter((item) => ids.has(item.id))
    .map(
      (
        item,
      ) => `<button type="button" class="actions-menu-item" role="menuitem" data-surface="${item.id}">
            <span class="codicon codicon-${item.icon}" aria-hidden="true"></span>
            <span>${escapeHtml(item.label)}</span>
          </button>`,
    )
    .join('');
}
const CODICON_DIR = ['out', 'codicons'] as const;
const RENDER_SCRIPT_DIR = ['out', 'webview'] as const;

export function webviewResourceRoots(extensionUri: vscode.Uri): vscode.Uri[] {
  return [
    vscode.Uri.joinPath(extensionUri, ...CODICON_DIR),
    vscode.Uri.joinPath(extensionUri, ...RENDER_SCRIPT_DIR),
    vscode.Uri.joinPath(extensionUri, 'media'),
  ];
}

/**
 * COLOUR POLICY: geometry and the terra brand accent are AGI-owned; surfaces,
 * text, controls, focus, and state colours follow the host theme. The sidebar
 * sits directly above native History, Context, and Memory views, so pinning the
 * webview dark in a light or high-contrast host makes one product look like two
 * unrelated extensions. `agiVsCodeCssVars` remains the fallback for hosts that
 * omit a VS Code colour token.
 *
 * Stateful foreground/background pairs must still come from the same family.
 * Warning, error, diff, button, and focus colours therefore use matching host
 * tokens with complete AGI fallbacks rather than mixing a host background with
 * a fixed-palette foreground.
 */
export function getWebviewContent(
  webview: vscode.Webview,
  extensionUri: vscode.Uri,
  nonce: string,
  initialMode: DeveloperAgentMode,
  initialEffort: DeveloperReasoningEffort,
  supportsEffort: boolean,
  meterCollapsed: boolean,
  tier?: string,
  showOnboarding = false,
  initialFollowUpBehavior: ComposerFollowUpBehavior = 'queue',
  binding: SessionBinding = { origin: 'chat', epoch: 0 },
): string {
  const bindingOrigin = escapeHtml(binding.origin);
  const bindingEpoch = Math.max(0, Math.trunc(binding.epoch));
  const cspSource = webview.cspSource;
  const modelOptionsHtml = getModelPickerOptionsForTier(tier)
    .map((option) => {
      const displayLabel = escapeHtml(option.label);
      if (option.availability !== 'live') {
        return `<option value="${option.id}" data-display-label="${displayLabel}" disabled>${displayLabel}, Coming soon</option>`;
      }
      if (!option.reachable) {
        return `<option value="${option.id}" data-display-label="${displayLabel}" disabled>${displayLabel}, ${escapeHtml(MODEL_LOCKED_HINT)}</option>`;
      }
      return `<option value="${option.id}" data-display-label="${displayLabel}">${displayLabel}</option>`;
    })
    .join('');
  const modeLabel = escapeHtml(DEVELOPER_AGENT_MODE_LABELS[initialMode]);
  const modeIcon = DEVELOPER_MODE_ICONS[initialMode];
  const followUpBehaviorLiteral = initialFollowUpBehavior === 'steer' ? 'steer' : 'queue';

  const codiconCssUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, ...CODICON_DIR, 'codicon.css'),
  );

  const renderJsUri = webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, ...RENDER_SCRIPT_DIR, 'render.js'),
  );
  const markUri = escapeHtml(
    webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'agi-symbol.png')).toString(),
  );

  // E43: signed out with no key and no local model, the first view offers three
  // ways in, and the four-screen intro is one dismissible checklist card.
  const emptyStateContent = `<img class="empty-state-mark" src="${markUri}" alt="" width="28" height="28" />
        <h2 class="empty-state-headline" id="emptyStateHeadline">Start a conversation</h2>
        <div class="empty-state-ways">
          <button type="button" class="signin-prompt signin-prompt--primary" data-action="sign-in" hidden>Sign in to AGI</button>
          <div class="empty-state-ways__more">
            <button type="button" class="empty-state-way" data-action="own-key" hidden>${escapeHtml(t('webview.signedOut.ownKey'))}</button>
            <button type="button" class="empty-state-way" data-action="local-model" hidden>${escapeHtml(t('webview.signedOut.localModel'))}</button>
          </div>
          <div class="empty-state-pending" id="signInPending" role="status" aria-live="polite" hidden>
            <span id="signInPendingText">${escapeHtml(t('webview.signInPending.noCode'))}</span>
            <div class="empty-state-ways__more">
              <button type="button" class="empty-state-way" data-action="copy-signin-code" id="signInPendingCopy">${escapeHtml(t('webview.signInPending.copyCode'))}</button>
              <a class="empty-state-way" id="signInPendingOpen" href="#" hidden>${escapeHtml(t('webview.signInPending.openPage'))}</a>
              <button type="button" class="empty-state-way" data-action="cancel-signin">${escapeHtml(t('webview.signInPending.cancel'))}</button>
            </div>
          </div>
        </div>
        <p class="empty-state-copy" id="emptyStateCopy">Ask about your code or describe a change.</p>
        <section class="getting-started" id="onboarding" aria-labelledby="onboardingTitle" ${showOnboarding ? '' : 'hidden'}>
          <div class="getting-started__head">
            <h3 id="onboardingTitle" tabindex="-1">${escapeHtml(t('webview.gettingStarted.title'))}</h3>
            <button type="button" class="icon-btn" id="onboardingSkip" title="${escapeHtml(t('webview.gettingStarted.dismissShort'))}" aria-label="${escapeHtml(t('webview.gettingStarted.dismiss'))}">
              <span class="codicon codicon-close" aria-hidden="true"></span>
            </button>
          </div>
          <ul class="getting-started__list">
            <li data-check="workspace">
              <span class="getting-started__mark" role="img" aria-label="${escapeHtml(t('webview.gettingStarted.notDone'))}"></span>
              <span class="getting-started__text" id="onboardingWorkspaceLede">${escapeHtml(t('webview.gettingStarted.workspace.untrusted'))}</span>
              <button type="button" class="onboarding-link" id="onboardingWorkspaceAction" hidden>${escapeHtml(t('webview.gettingStarted.workspace.manageTrust'))}</button>
            </li>
            <li data-check="account">
              <span class="getting-started__mark" role="img" aria-label="${escapeHtml(t('webview.gettingStarted.notDone'))}"></span>
              <span class="getting-started__text">${escapeHtml(t('webview.gettingStarted.account'))}</span>
            </li>
            <li data-check="tip">
              <span class="getting-started__mark" aria-hidden="true"></span>
              <span class="getting-started__text">${escapeHtml(t('webview.gettingStarted.mode'))}</span>
              <button type="button" class="onboarding-link" id="onboardingModeAction">${escapeHtml(t('webview.gettingStarted.modeAction'))}</button>
            </li>
            <li data-check="tip">
              <span class="getting-started__mark" aria-hidden="true"></span>
              <span class="getting-started__text">${escapeHtml(t('webview.gettingStarted.diff'))}</span>
            </li>
          </ul>
          <p class="getting-started__links">
            <button type="button" class="onboarding-link" id="onboardingPermissionDocs">${escapeHtml(t('webview.gettingStarted.permissionDocs'))}</button>
            <button type="button" class="onboarding-link" id="onboardingPrivacySettings">${escapeHtml(t('webview.gettingStarted.privacy'))}</button>
            <button type="button" class="onboarding-link" id="onboardingGetHelp">${escapeHtml(t('webview.gettingStarted.help'))}</button>
          </p>
        </section>`;

  return /* html */ `<!DOCTYPE html>
<html lang="${currentLocale()}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy"
    content="default-src 'none';
             style-src 'nonce-${nonce}' ${cspSource};
             script-src 'nonce-${nonce}' ${cspSource};
             img-src ${cspSource} blob:;
             font-src ${cspSource};" />
  <title>${PRODUCT_NAMES.code}</title>
  <link rel="stylesheet" href="${codiconCssUri}" />
  <style nonce="${nonce}">
    :root {
      /* Host theme first; AGI tokens are complete fallbacks for compatible IDEs. */
      ${cssVarsToString(agiVsCodeCssVars)}
      --bg-base: var(--vscode-sideBar-background, var(--agi-vscode-bg));
      /* Boxes are solid steps up from the panel's own ground. The host colours made for section headers
         are see-through in several themes, so a card or menu painted with them let the chat show through. */
      --bg-elevated: color-mix(in srgb, var(--vscode-foreground, var(--agi-vscode-text)) 5%, var(--bg-base));
      --bg-overlay: color-mix(in srgb, var(--vscode-foreground, var(--agi-vscode-text)) 10%, var(--bg-base));
      --bg-control-hover: color-mix(in srgb, var(--vscode-foreground, var(--agi-vscode-text)) 16%, var(--bg-base));
      --bg-popover: var(--vscode-editorWidget-background, var(--agi-vscode-surface));
      --accent-teal: var(--vscode-button-background, var(--agi-vscode-button));
      --accent-terra: var(--agi-vscode-terra);
      --accent-terra-foreground: var(--agi-vscode-button-text);
      --text-primary: var(--vscode-foreground, var(--agi-vscode-text));
      --text-secondary: var(--vscode-descriptionForeground, var(--agi-vscode-text-muted));
      /* One soft hairline for boxes and lists. Controls carry their own solid fill and no outline; a high
         contrast theme's contrastBorder draws every edge. */
      --edge: var(--vscode-contrastBorder, color-mix(in srgb, var(--text-primary) 12%, var(--bg-base)));
      --border: var(--edge);
      --control-border: var(--vscode-contrastBorder, transparent);
      /* A field being typed in firms up its edge a little; the caret says where the typing goes. */
      --field-edge-active: var(--vscode-contrastActiveBorder, color-mix(in srgb, var(--text-primary) 24%, var(--bg-base)));
      --button-text: var(--vscode-button-foreground, var(--agi-vscode-button-text));
      --hover: var(--vscode-list-hoverBackground, var(--agi-vscode-hover));
      --success: var(--vscode-testing-iconPassed, var(--agi-vscode-success));
      /* Line counts use the theme's own ink for added and deleted, made to be read as text. */
      --added: color-mix(in srgb, var(--vscode-gitDecoration-addedResourceForeground, var(--success)) 65%, var(--text-primary));
      --removed: color-mix(in srgb, var(--vscode-gitDecoration-deletedResourceForeground, var(--error)) 65%, var(--text-primary));
      --caution: color-mix(in srgb, var(--warning) 60%, var(--text-primary));
      --warning: var(--vscode-inputValidation-warningForeground, var(--vscode-editorWarning-foreground, var(--agi-vscode-warning)));
      --warning-bg: var(--vscode-inputValidation-warningBackground, var(--agi-vscode-warning-bg));
      --warning-border: var(--vscode-inputValidation-warningBorder, var(--agi-vscode-warning-border));
      --error: var(--vscode-inputValidation-errorForeground, var(--vscode-errorForeground, var(--agi-vscode-danger)));
      --error-bg: var(--vscode-inputValidation-errorBackground, var(--agi-vscode-danger-bg));
      --error-border: var(--vscode-inputValidation-errorBorder, var(--agi-vscode-danger-border));
      --link: var(--vscode-textLink-foreground, var(--accent-teal));
      --link-active: var(--vscode-textLink-activeForeground, var(--link));
      --pressed: var(--vscode-toolbar-activeBackground, color-mix(in srgb, var(--text-primary) 14%, transparent));
      ${cssVarsToString(agiCornerCssVars)}
      ${cssVarsToString(agiMotionCssVars)}
      --duration-spin: 1000ms;
      --duration-pulse: 1200ms;
      --elevation-2: 0 6px 20px var(--vscode-widget-shadow);
      --elevation-3: 0 10px 28px var(--vscode-widget-shadow);
      --z-content: 1;
      --z-dropdown: 20;
      --z-popover: 30;
      --z-overlay: 50;
      --z-sheet: 60;
      --control-sm: 24px;
      --control-md: 28px;
      --control-lg: 32px;
      --type-display-size: clamp(19px, 6vw, 28px);
      --type-display-height: 1.1;
      /* Follows the editor font size so a raised size still grows the chat, with a
         floor of 14 px body and 13 px small text (VSCODE-TEXT-SIZE-FOLLOWS-EDITOR-01,
         option B). */
      --type-base-size: max(14px, var(--vscode-font-size, 13px));
      --type-h2-size: calc(var(--type-base-size) + 3px);
      --type-h2-height: 1.3;
      --type-h3-size: calc(var(--type-base-size) + 1px);
      --type-h3-height: 1.35;
      --type-title-size: calc(var(--type-base-size) + 2px);
      --type-title-height: 1.3;
      --type-body-size: var(--type-base-size);
      --type-body-height: 1.5;
      --type-body-small-size: max(13px, calc(var(--type-base-size) - 1px));
      --type-body-small-height: 1.5;
      --type-label-size: max(13px, calc(var(--type-base-size) - 1px));
      --type-label-height: 1.3;
      --type-caption-size: max(13px, calc(var(--type-base-size) - 1px));
      --type-caption-height: 1.4;
      --type-code-family: var(--vscode-editor-font-family, 'SF Mono', Menlo, Consolas, monospace);
      --type-code-size: max(13px, calc(var(--type-base-size) - 1px));
      --type-code-height: 1.5;
      --message-actions-gap: 4px;
      --conversation-width: 768px;
    }

    /* Several themes, VS Code's own light one among them, give both inks the same colour. */
    :root[data-one-ink] { --text-secondary: color-mix(in srgb, var(--text-primary) 78%, var(--bg-base)); }

    /* Boxes the browser draws, such as a tick, follow the theme too. */
    body.vscode-light, body.vscode-high-contrast-light { color-scheme: light; }
    body.vscode-dark, body.vscode-high-contrast { color-scheme: dark; }

    * { box-sizing: border-box; margin: 0; padding: 0; scrollbar-width: auto; scrollbar-color: auto; }
    /* With the standard properties above on auto, these rules apply, and Windows and Linux draw no arrow buttons. */
    ::-webkit-scrollbar { width: 8px; height: 8px; }
    ::-webkit-scrollbar-track, ::-webkit-scrollbar-corner { background: transparent; }
    ::-webkit-scrollbar-button { display: none; }
    ::-webkit-scrollbar-thumb { border-radius: 4px; background: var(--vscode-scrollbarSlider-background, var(--bg-control-hover)); }
    ::-webkit-scrollbar-thumb:hover { background: var(--vscode-scrollbarSlider-hoverBackground, var(--text-secondary)); }
    button, input, select, textarea { font-family: inherit; }

    body {
      background: var(--bg-base);
      color: var(--text-primary);
      /* VSCX-15: follow the editor's own typography. A hardcoded stack ignored
         the user's font choice and, more importantly, their font *size*.
         which is an accessibility setting, not a preference. The literals stay
         as fallbacks for a host that does not define these. */
      font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif);
      font-size: var(--type-body-size);
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      position: relative;
    }

    /* ── Header ── */
    .header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 44px;
      padding: 6px 10px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-base);
      flex-shrink: 0;
    }

    .header-title {
      font-size: var(--type-body-size);
      line-height: var(--type-body-height);
      font-weight: 600;
      color: var(--text-primary);
      letter-spacing: -0.01em;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    /* Brand mark. */
    .brand-mark {
      width: 18px;
      height: 18px;
      color: var(--text-primary);
      flex-shrink: 0;
      line-height: 0;
    }
    .brand-mark img { display: block; width: 18px; height: 18px; object-fit: contain; }

    /* One stable trust-boundary identity. The boundary and provider used to be
       separate badges, which could briefly disagree while host messages arrived
       in different orders. This single surface is recomputed from both facts. */
    .session-identity {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      color: var(--text-secondary);
      white-space: nowrap;
      min-width: 0;
      max-width: min(190px, 52vw);
      overflow: hidden;
      flex-shrink: 1;
    }
    .session-identity-icon { flex-shrink: 0; font: normal 15px/1 codicon; }
    .session-identity-icon::before { content: '\\ebaa'; }
    .session-identity[data-boundary='local'] .session-identity-icon::before { content: '\\ea7a'; }
    .session-identity[data-boundary='byok'] .session-identity-icon::before { content: '\\eb11'; }
    .session-identity[data-boundary='none'] .session-identity-icon { display: none; }
    .session-identity-copy {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .header-left {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }

    .header-actions {
      display: flex;
      gap: 2px;
      align-items: center;
      flex-shrink: 0;
    }

    .header-account {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: var(--control-md);
      max-width: 128px;
      margin-inline-start: 4px;
      padding: 0 8px 0 5px;
      border: 1px solid var(--control-border);
      border-radius: var(--corner-pill);
      background: var(--bg-overlay);
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      font-weight: 600;
      white-space: nowrap;
    }
    .header-account[hidden] { display: none; }
    .header-account[data-state='signed-in']:has(.header-account__label[hidden]) { padding: 0 5px; background: none; }
    .header-account:not([data-state='signed-in']) { padding-inline-start: 8px; }
    .header-account:hover { background: var(--bg-control-hover); }
    .header-account:focus-visible {
      outline: 1px solid var(--vscode-focusBorder, var(--accent-teal));
      outline-offset: 1px;
    }
    .header-account__avatar {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      background: var(--accent-teal);
      color: var(--button-text);
      font-size: 9px;
      letter-spacing: 0.2px;
    }
    .header-account__avatar[hidden] { display: none; }
    .header-account__label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .icon-btn {
      background: none;
      border: none;
      color: var(--text-secondary);
      cursor: pointer;
      width: var(--control-md);
      height: var(--control-md);
      padding: 0;
      border-radius: var(--corner-control);
      font-size: 14px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      transition: color var(--duration-quick) var(--curve-standard),
                  background var(--duration-quick) var(--curve-standard);
    }
    .icon-btn:hover {
      color: var(--text-primary);
      background: var(--bg-overlay);
    }

    .runtime-status {
      margin: 8px 10px 0;
      padding: 12px;
      /* VS Code input-validation tokens are designed for a thin input popup,
       * not a persistent sidebar card. Some host themes pair a saturated
       * yellow foreground with a pale green validation background, which made
       * this first-run blocker both visually loud and difficult to read. Keep
       * the host warning hue, but build the card on the normal sidebar surface
       * and use the regular foreground for explanatory copy. */
      border: 1px solid var(--edge);
      border-radius: var(--corner-field);
      background: var(--bg-elevated);
      color: var(--text-primary);
      display: none;
      flex-direction: column;
      gap: 6px;
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }

    .runtime-status strong {
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      color: var(--warning);
    }

    .runtime-status-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    .runtime-status button {
      border: 0;
      border-radius: var(--corner-control);
      padding: 4px 8px;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      cursor: pointer;
    }

    .runtime-status button.runtime-status-secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }

    .runtime-status button[disabled] {
      cursor: default;
      opacity: 0.6;
    }

    /* The refused-account notice stands where the composer was. */
    .account-notice {
      padding: 12px;
      border: 1px solid var(--edge);
      border-radius: var(--corner-field);
      background: var(--bg-elevated);
      color: var(--text-primary);
      flex-direction: column;
      gap: 6px;
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }

    .account-notice:not([hidden]) {
      display: flex;
    }

    .account-notice strong {
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      color: var(--warning);
    }

    .account-notice-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }

    .account-notice button {
      border: 0;
      border-radius: var(--corner-control);
      padding: 4px 8px;
      background: var(--vscode-button-background);
      color: var(--vscode-button-foreground);
      cursor: pointer;
    }

    .account-notice button.account-notice-secondary {
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
    }

    .input-area.account-blocked > .composer-card,
    .input-area.account-blocked > .composer-status,
    .input-area.account-blocked > .dictation-recovery {
      display: none;
    }

    /* ── Getting started (E43): one dismissible card in the empty state ── */
    .empty-state-ways {
      order: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
    }
    .empty-state-ways .signin-prompt--primary { order: 0; }
    /* High contrast themes give buttons no fill; the host button border keeps the
       primary action reading as a button there. */
    .empty-state-ways .signin-prompt--primary { border-color: var(--vscode-contrastBorder, var(--vscode-button-border, var(--accent-teal))); }
    .empty-state-ways__more {
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
    }
    .empty-state-ways__more:not(:has(> :not([hidden]))) { display: none; }
    .empty-state-way {
      min-height: var(--control-lg);
      padding: 0 12px;
      border: 1px solid var(--control-border);
      border-radius: var(--corner-control);
      background: var(--bg-overlay);
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .empty-state-way[hidden] { display: none; }
    a.empty-state-way { display: inline-flex; align-items: center; text-decoration: none; }
    .empty-state-pending {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 8px;
      color: var(--text-secondary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .empty-state-pending[hidden] { display: none; }
    .empty-state-way:hover { background: var(--hover); }
    .getting-started {
      order: 1;
      align-self: center;
      width: min(100%, 400px);
      margin-top: 16px;
      padding: 10px 12px 12px;
      border: 1px solid var(--border);
      border-radius: var(--corner-field);
      background: var(--bg-elevated);
      text-align: left;
    }
    .getting-started[hidden] { display: none; }
    .getting-started__head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .getting-started h3 {
      margin: 0;
      color: var(--text-primary);
      font-size: var(--type-label-size);
      font-weight: 600;
      line-height: var(--type-label-height);
    }
    .getting-started h3:focus { outline: none; }
    .getting-started__list {
      display: grid;
      gap: 6px;
      margin: 8px 0 0;
      padding: 0;
      list-style: none;
    }
    .getting-started__list li {
      display: grid;
      grid-template-columns: 16px minmax(0, 1fr) auto;
      align-items: center;
      gap: 8px;
      margin: 0;
      list-style: none;
      color: var(--text-secondary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .getting-started__mark {
      inline-size: 12px;
      block-size: 12px;
      border: 1px solid var(--text-secondary);
      border-radius: 50%;
    }
    li[data-check="tip"] .getting-started__mark {
      inline-size: 4px;
      block-size: 4px;
      margin-inline-start: 4px;
      border: 0;
      background: var(--text-secondary);
    }
    .getting-started__mark { position: relative; }
    li[data-done="true"] .getting-started__mark {
      border-color: var(--accent-teal);
      background: var(--accent-teal);
    }
    li[data-done="true"] .getting-started__mark::after {
      content: "";
      position: absolute;
      inset-inline-start: 3px;
      inset-block-start: 1px;
      inline-size: 3px;
      block-size: 6px;
      border-inline-end: 1.5px solid var(--button-text);
      border-block-end: 1.5px solid var(--button-text);
      transform: rotate(45deg);
    }
    .getting-started__links {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      margin: 10px 0 0;
    }
    .onboarding-link {
      padding: 2px 0;
      border: 0;
      background: transparent;
      color: var(--vscode-textLink-foreground, var(--accent-teal));
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .onboarding-link[hidden] { display: none; }
    .onboarding-link:hover { text-decoration: underline; }

    button:focus-visible,
    [role="menuitem"]:focus-visible {
      outline: 2px solid var(--vscode-focusBorder, var(--accent-teal));
      outline-offset: 2px;
    }

    button:not(:disabled):active,
    #sendBtn:not(:disabled):active,
    #stopBtn:not(:disabled):active,
    [role="menuitem"]:not([aria-disabled="true"]):active,
    [role="option"]:not([aria-disabled="true"]):active {
      background-image: linear-gradient(var(--pressed), var(--pressed));
    }

    /* ── Messages ── */
    .transcript {
      display: flex;
      flex: 1;
      flex-direction: column;
      min-height: 0;
    }

    .transcript-prompt {
      display: flex;
      align-items: center;
      gap: 6px;
      padding: 5px 12px;
      background: var(--bg-base);
      color: var(--text-secondary);
      border: 0;
      border-bottom: 1px solid var(--border);
      font: inherit;
      font-size: var(--type-caption-size);
      text-align: start;
      cursor: pointer;
    }
    .transcript-prompt[hidden] { display: none; }
    .transcript-prompt:hover { color: var(--text-primary); }
    .transcript-prompt:focus-visible { outline-offset: -2px; }
    .transcript-prompt__text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    #messages {
      flex: 1;
      overflow-y: auto;
      padding: 10px max(12px, calc((100% - var(--conversation-width)) / 2)) 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }


    .message {
      max-width: 100%;
      padding: 9px 12px;
      border-radius: var(--corner-field);
      line-height: var(--type-body-height);
      white-space: pre-wrap;
      word-break: break-word;
    }

    .message.user {
      background: var(--bg-overlay);
      max-width: 85%;
      align-self: flex-end;
      color: var(--text-primary);
      border: 1px solid var(--vscode-contrastBorder, transparent);
      border-radius: var(--corner-surface);
    }
    .message.user[data-delivery-state]::after {
      display: block;
      margin-top: 3px;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      text-align: right;
    }
    .message.user[data-delivery-state='sending']::after { content: 'Sending'; }
    .message.user[data-delivery-state='queued']::after { content: 'Queued'; }
    .message-attachments {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      margin-top: 6px;
    }
    .message-attachment {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      max-width: 100%;
      padding: 1px 6px;
      border: 1px solid var(--control-border);
      border-radius: var(--corner-pill);
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      overflow-wrap: anywhere;
      background: var(--bg-control-hover);
    }
    .sent-context {
      margin-top: 6px;
      color: var(--text-secondary);
      text-align: start;
      white-space: normal;
    }
    .sent-context summary {
      width: fit-content;
      cursor: pointer;
      font-size: var(--type-caption-size);
    }
    .sent-context summary:focus-visible,
    .sent-context pre:focus-visible {
      outline: 2px solid var(--vscode-focusBorder, var(--accent-teal));
      outline-offset: 2px;
    }
    .sent-context ul { margin: 6px 0 0; padding: 0; list-style: none; }
    .sent-context li { margin-left: 0; list-style: none; }
    .sent-context li + li { margin-top: 8px; }
    .sent-context li > div { color: var(--text-primary); overflow-wrap: anywhere; }
    .sent-context pre {
      max-height: 12em;
      overflow: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .message.user[data-delivery-state='running']::after { content: 'Running'; }
    .message.user[data-delivery-state='steered']::after { content: 'Steered'; }
    .message.user[data-delivery-state='failed']::after {
      content: 'Not sent';
      color: var(--error);
    }
    .message.user[data-delivery-state='cancelled']::after { content: 'Cancelled'; }

    .message.assistant {
      background: transparent;
      align-self: stretch;
      color: var(--text-primary);
      padding: 2px 4px;
    }

    .message-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 2px;
      margin-top: var(--message-actions-gap);
      white-space: normal;
      opacity: 0;
      transition: opacity var(--duration-quick) var(--curve-standard);
    }
    .message.user .message-actions--queued { opacity: 1; justify-content: flex-end; }
    /* The hover actions of a delivered prompt sit under the bubble, not inside
       it, so the bubble has no empty last row (VSCODE-SENT-BUBBLE-EMPTY-ROW-01). */
    .message.user:has(> .message-actions--user) {
      position: relative;
      margin-bottom: calc(var(--control-sm) + 4px);
    }
    .message.user > .message-actions--user {
      position: absolute;
      inset-inline-end: 0;
      inset-block-start: calc(100% + 2px);
      margin-top: 0;
    }
    .message-actions--user { justify-content: flex-end; }
    .message.user:hover .message-actions--user,
    .message-actions--user:focus-within { opacity: 1; }
    .message.user[data-delivery-state] .message-actions--user { display: none; }
    .message.assistant:not(:has(~ .message.assistant)) .message-actions,
    .message.assistant:hover .message-actions,
    .message-actions:focus-within {
      opacity: 1;
    }
    .message-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--control-sm);
      height: var(--control-sm);
      padding: 0;
      border: 0;
      border-radius: var(--corner-control);
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
    }
    .message-action:hover {
      background: var(--hover);
      color: var(--text-primary);
    }
    .message-action[aria-pressed='true'] { color: var(--text-primary); }
    .message.assistant .message-actions:has(.message-action--bookmark[aria-pressed='true']) {
      opacity: 1;
    }
    @media (hover: hover) {
      .message.assistant:not(:hover) .message-actions:has(.message-action--bookmark[aria-pressed='true']):not(:focus-within)
        .message-action:not(.message-action--bookmark) { opacity: 0; }
    }
    .message-sources {
      margin-top: var(--message-actions-gap);
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .message-sources summary { cursor: pointer; }
    .message-sources__list { margin: 4px 0 0; padding-left: 20px; }
    .message-sources__list li { margin: 2px 0; }
    .message-sources__host { margin-left: 6px; }
    .message-action--regenerate { display: none; }
    .message.assistant.message--latest .message-action--regenerate { display: inline-flex; }
    .message-meta {
      align-self: center;
      margin-left: 6px;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    details.message-meta[open] { flex-basis: 100%; align-self: auto; }
    details.message-meta > summary {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      min-height: var(--control-sm);
      padding: 0 4px;
      border-radius: var(--corner-control);
      cursor: pointer;
      list-style: none;
    }
    details.message-meta > summary::-webkit-details-marker { display: none; }
    details.message-meta > summary::after {
      content: "";
      inline-size: 4px;
      block-size: 4px;
      border-inline-end: 1px solid currentColor;
      border-block-end: 1px solid currentColor;
      transform: rotate(45deg) translateY(-1px);
    }
    details.message-meta[open] > summary::after { transform: rotate(225deg) translateY(-1px); }
    details.message-meta > summary:hover { background: var(--hover); color: var(--text-primary); }
    details.message-meta > summary:focus-visible {
      outline: 2px solid var(--vscode-focusBorder, var(--accent-teal));
      outline-offset: 1px;
    }
    .message-meta__detail { display: grid; gap: 2px; padding: 4px 4px 0; overflow-wrap: anywhere; }
    .message-actions:has(details.message-meta[open]) { opacity: 1; }

    /* A failed turn is a notice in the transcript, not an input-validation
       box. The error border and the Activity row carry the signal; a saturated
       fill behind a paragraph of prose does not. */
    .message.error {
      background: var(--bg-elevated);
      border: 1px solid var(--edge);
      color: var(--text-primary);
      align-self: stretch;
      display: grid;
      gap: 8px;
      border-radius: var(--corner-surface);
      padding: 12px;
    }
    .error-headline .codicon { flex-shrink: 0; font-size: 16px; line-height: inherit; color: var(--error); }
    .message.notice .error-headline .codicon { color: var(--text-secondary); }
    .error-headline {
      display: flex;
      gap: 8px;
      color: var(--text-primary);
      font-size: var(--type-body-small-size);
      line-height: var(--type-body-small-height);
    }
    .error-hint {
      margin-top: 4px;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .error-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .error-retry {
      height: var(--control-md);
      padding: 0 12px;
      border: 1px solid var(--control-border);
      border-radius: var(--corner-control);
      background: var(--bg-overlay);
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .error-retry:hover { background: var(--bg-control-hover); }
    .error-details {
      flex: 1 1 100%;
      min-width: 0;
    }
    .error-details-toggle {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      min-height: var(--control-md);
      padding: 0 4px;
      border: 0;
      border-radius: var(--corner-control);
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      text-align: left;
    }
    .error-details-toggle:hover { background: var(--hover); color: var(--text-primary); }
    .error-details-toggle__chevron { font-size: 14px; transition: transform var(--duration-quick) var(--curve-standard); }
    .error-details-toggle[aria-expanded='true'] .error-details-toggle__chevron { transform: rotate(90deg); }
    .error-detail-text {
      margin-top: 6px;
      max-height: 180px;
      overflow: auto;
      color: var(--text-secondary);
      font-family: var(--type-code-family);
      font-size: var(--type-code-size);
      line-height: var(--type-code-height);
      white-space: pre-wrap;
      word-break: break-word;
    }

    /* A question AGI waits on sits directly above the message box, never up in the
       transcript where the next lines push it out of sight. */
    .approval-dock { position: relative; display: flex; flex-direction: column; flex: 0 1 auto; min-height: 0; }
    .approval-dock:empty { display: none; }
    .approval-card {
      display: flex;
      flex-direction: column;
      max-height: min(62vh, 520px);
      min-height: 84px;
      margin-bottom: 8px;
      border: 1px solid var(--edge);
      border-radius: var(--corner-surface);
      background: var(--bg-elevated);
      overflow: hidden auto;
      flex-shrink: 1;
    }
    .approval-card__head, .approval-card__file, .approval-card__notes, .approval-card__actions { flex-shrink: 0; }
    .approval-card[hidden] { display: none; }
    .approval-card:focus-visible { outline: none; }
    .approval-card__head {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      padding: 12px 8px 0 12px;
    }
    .approval-card__head > .codicon { flex-shrink: 0; margin-top: 1px; font-size: 16px; color: var(--text-secondary); }
    .approval-card[data-serious] .approval-card__head > .codicon { color: var(--caution); }
    .approval-card__title {
      flex: 1;
      min-width: 0;
      margin: 0;
      color: var(--text-primary);
      font: inherit;
      font-weight: 600;
      line-height: var(--type-label-height);
      overflow-wrap: anywhere;
    }
    .approval-card__position {
      flex-shrink: 0;
      padding-inline-end: 4px;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
    }
    .approval-card__body {
      flex: 0 1 auto;
      min-height: 44px;
      overflow-y: auto;
      margin-top: 8px;
      border-block: 1px solid var(--edge);
      background: var(--vscode-editor-background, var(--bg-base));
    }
    .approval-card__detail, .approval-card__command {
      margin: 0;
      padding: 8px 12px;
      border: 0;
      border-radius: 0;
      background: none;
      color: var(--text-primary);
      font-family: var(--type-code-family);
      font-size: var(--type-code-size);
      line-height: var(--type-code-height);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .approval-card__command::before { content: '$ '; color: var(--text-secondary); }
    .approval-card__notes { padding: 8px 12px 0; }
    .approval-card__note, .approval-card__highlight {
      margin: 0;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      overflow-wrap: anywhere;
    }
    .approval-card__highlight { color: var(--text-primary); font-weight: 600; }
    .approval-card__highlight-label { color: var(--text-secondary); font-weight: 400; }
    .approval-card__actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
      padding: 10px 12px 12px;
    }
    .approval-card__action {
      min-height: var(--control-lg);
      padding: 0 14px;
      border: 1px solid var(--control-border);
      border-radius: var(--corner-control);
      background: var(--bg-overlay);
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .approval-card__action:hover { background: var(--bg-control-hover); }
    .approval-card__action--primary {
      background: var(--accent-teal);
      color: var(--button-text);
    }
    .approval-card__action--primary:hover { background: var(--vscode-button-hoverBackground, var(--accent-teal)); }
    .approval-card[data-serious] .approval-card__action--primary { background: var(--bg-overlay); color: var(--text-primary); }
    .approval-card[data-serious] .approval-card__action--primary:hover { background: var(--bg-control-hover); }
    .approval-card__action[data-placed-focus]:focus-visible { outline: 1px solid transparent; }
    .approval-card__action[data-placed-focus]:not(.approval-card__action--primary) { background: var(--bg-control-hover); }
    .approval-card__action--quiet { background: none; color: var(--text-secondary); padding-inline: 8px; }
    .approval-card__action--quiet:hover { background: var(--bg-overlay); color: var(--text-primary); }
    .approval-card__action:disabled { cursor: default; opacity: 0.6; }
    .approval-card__allow { display: inline-flex; gap: 1px; }
    .approval-card__allow > .approval-card__action:not(:last-child) {
      border-top-right-radius: 0;
      border-bottom-right-radius: 0;
    }
    .approval-card__more {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      padding: 0;
      border-top-left-radius: 0;
      border-bottom-left-radius: 0;
    }
    .approval-menu {
      position: absolute;
      inset-inline-start: 12px;
      bottom: var(--approval-menu-bottom, 60px);
      z-index: var(--z-popover);
      display: none;
      flex-direction: column;
      width: min(320px, calc(100% - 24px));
      max-height: var(--menu-room, 50vh);
      overflow-y: auto;
      padding: 4px;
      border: 1px solid var(--edge);
      border-radius: var(--corner-field);
      background: var(--bg-popover);
      box-shadow: var(--elevation-2);
    }
    .approval-menu.open { display: flex; }
    .approval-menu__item {
      display: grid;
      gap: 1px;
      padding: 7px 10px;
      border: 0;
      border-radius: var(--corner-control);
      background: none;
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      text-align: start;
    }
    .approval-menu__item:hover, .approval-menu__item:focus-visible { background: var(--bg-overlay); }
    .approval-menu__item:focus-visible { outline-offset: -2px; }
    /* Arabic words run right to left inside the line, while the panel keeps VS Code's own direction. */
    .approval-card__title, .approval-card__note, .approval-menu__label, .approval-menu__hint, .change-gap { text-align: left; }
    #userInput::placeholder { unicode-bidi: plaintext; text-align: left; }
    .approval-menu__hint { color: var(--text-secondary); font-size: var(--type-caption-size); line-height: var(--type-caption-height); }
    .question-options { display: grid; gap: 6px; padding: 10px 12px 0; overflow-y: auto; min-height: 54px; }
    .question-option { min-width: 0; }
    .question-options .approval-card__action {
      width: 100%;
      padding-block: 6px;
      white-space: normal;
      overflow-wrap: anywhere;
      text-align: start;
    }
    .question-option__label, .question-option__description { display: block; }
    .question-option__description {
      margin-top: 1px;
      color: color-mix(in srgb, var(--text-secondary) 50%, var(--text-primary));
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .question-option__preview { margin-top: 4px; padding-inline: 14px; color: var(--text-secondary); }
    .question-option__preview summary { cursor: pointer; }
    .question-option__preview summary:focus-visible,
    .question-option__preview pre:focus-visible {
      outline: 2px solid var(--vscode-focusBorder, var(--accent-teal));
      outline-offset: 2px;
    }
    .question-option__preview pre {
      max-height: 12em;
      overflow: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .approval-card__not-sent {
      padding: 8px 12px 0;
      color: var(--error);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    /* What was answered stays as one quiet line at the place in the story where it happened. */
    .approval-note {
      display: flex;
      align-items: baseline;
      gap: 8px;
      padding: 3px 4px;
      color: var(--text-secondary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      flex-shrink: 0;
    }
    .approval-note .codicon { width: 16px; font-size: 14px; flex-shrink: 0; align-self: center; }
    .approval-card__outcome { min-width: 0; overflow-wrap: anywhere; }

    /* A change as lines: the old ones red, the new ones green, in the editor's own colours. */
    .change-view {
      padding-block: 4px;
      background: var(--vscode-editor-background, var(--bg-base));
      color: var(--vscode-editor-foreground, var(--text-primary));
      font-family: var(--type-code-family);
      font-size: var(--type-code-size);
      line-height: var(--type-code-height);
    }
    .change-row {
      display: grid;
      grid-template-columns: minmax(3ch, auto) 2ch minmax(0, 1fr);
      padding-inline: 8px 12px;
    }
    .change-view--plain .change-row { grid-template-columns: 2ch minmax(0, 1fr); padding-inline-start: 12px; }
    .change-view--plain .change-row__line { display: none; }
    .change-row--added { background: var(--vscode-diffEditor-insertedLineBackground, color-mix(in srgb, var(--success) 18%, transparent)); }
    .change-row--removed { background: var(--vscode-diffEditor-removedLineBackground, color-mix(in srgb, var(--error) 18%, transparent)); }
    .change-row__line {
      padding-inline-end: 6px;
      color: var(--text-secondary);
      text-align: end;
      user-select: none;
    }
    .change-row__mark { color: var(--text-secondary); text-align: center; user-select: none; }
    .change-row--added .change-row__line, .change-row--removed .change-row__line { color: color-mix(in srgb, var(--text-secondary) 40%, var(--text-primary)); }
    .change-row--added .change-row__mark { color: color-mix(in srgb, var(--added) 60%, var(--text-primary)); }
    .change-row--removed .change-row__mark { color: color-mix(in srgb, var(--removed) 50%, var(--text-primary)); }
    .change-row__word { border-radius: 2px; }
    .change-row--added .change-row__word { background: var(--vscode-diffEditor-insertedTextBackground, color-mix(in srgb, var(--success) 26%, transparent)); }
    .change-row--removed .change-row__word { background: var(--vscode-diffEditor-removedTextBackground, color-mix(in srgb, var(--error) 26%, transparent)); }
    .change-row__text { white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 4; }
    .change-gap--added { background: var(--vscode-diffEditor-insertedLineBackground, color-mix(in srgb, var(--success) 18%, transparent)); }
    .change-gap--removed { background: var(--vscode-diffEditor-removedLineBackground, color-mix(in srgb, var(--error) 18%, transparent)); }
    .change-gap {
      padding: 2px 12px;
      color: var(--text-secondary);
      font-family: var(--vscode-font-family);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .change-file {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      width: 100%;
      min-height: 30px;
      color: var(--text-primary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .approval-card__file { padding-inline: 12px 8px; }
    .approval-card__body > .approval-card__file { background: var(--bg-elevated); border-block: 1px solid var(--edge); }
    .approval-card__body > .approval-card__file:first-child { border-top: 0; }
    .approval-card__file .change-file__name { font-weight: 400; }
    .change-file__name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .change-file__folder {
      flex: 0 1000 auto;
      min-width: 0;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .change-counts { display: inline-flex; gap: 6px; flex-shrink: 0; margin-inline-start: auto; font-variant-numeric: tabular-nums; }
    .change-counts__added { color: var(--added); }
    .change-counts__removed { color: var(--removed); }

    .message.system {
      text-align: center;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      background: none;
      padding: 4px 0;
    }

    .typing-indicator {
      display: flex;
      gap: 4px;
      padding: 6px 0;
    }

    .typing-mark {
      width: 16px;
      height: 16px;
      animation: typing-mark-spin var(--duration-spin) linear infinite;
    }

    @keyframes typing-mark-spin {
      to { transform: rotate(360deg); }
    }

    .codicon.codicon-loading::before {
      content: '';
      display: block;
      width: 1em;
      height: 1em;
      background-image: url("${markUri}"); background-position: center; background-size: contain; background-repeat: no-repeat;
    }

    /* ── Input area / composer (design-spec §7) ── */
    .input-area {
      background: var(--bg-base);
      width: 100%;
      max-width: calc(var(--conversation-width) + 24px);
      align-self: center;
      padding: 6px 12px 8px;
      display: flex;
      flex-direction: column;
      gap: 0;
      flex: 0 1 auto;
      min-height: 0;
      max-height: calc(100vh - 44px);
      position: relative;
    }
    .input-area > :not(.approval-dock) { flex-shrink: 0; }

    /* The message box: room for two lines, one row of tools, one clear Send. */
    .composer-card {
      --composer-ground: var(--vscode-input-background, var(--bg-overlay));
      --composer-fill: color-mix(in srgb, var(--text-primary) 9%, var(--composer-ground));
      --composer-fill-strong: color-mix(in srgb, var(--text-primary) 18%, var(--composer-ground));
      background: var(--composer-ground);
      border: 1px solid var(--vscode-contrastBorder, var(--edge));
      border-radius: var(--corner-surface);
      position: relative;
      display: flex;
      flex-direction: column;
      overflow: visible;
      transition: border-color var(--duration-quick) var(--curve-standard);
    }
    .composer-card:focus-within { border-color: var(--field-edge-active); }
    /* Reached with the Tab key the box says so clearly; a click or the panel itself draws no ring. */
    .composer-card:has(#userInput:focus-visible:not([data-pointer-focus])) {
      outline: 2px solid var(--vscode-focusBorder, var(--accent-teal));
      outline-offset: 1px;
    }

    .model-row { display: none; } /* hidden, model is now in bottom controls row */

    .input-row {
      display: flex;
      gap: 0;
      align-items: flex-end;
      padding: 12px 14px 0;
    }

    #userInput {
      /*
       * width:100%, NOT flex:1. The parent .input-wrapper is a block box
       * (position:relative, stacking the mention dropdown, this textarea and the
       * hint vertically), so a flex property here has nothing to resolve against
       * and the textarea silently falls back to its intrinsic cols width.
       * about 150px, leaving most of the composer dead space at every panel
       * width. Do not "fix" this by making the wrapper display:flex: that would
       * lay its three children out in a row.
       */
      width: 100%;
      box-sizing: border-box;
      min-width: 0;
      background: transparent;
      border: 0;
      outline: 0;
      color: var(--text-primary);
      font-family: inherit;
      /* Follow the editor's configured size, matching :root above. A hardcoded
         13px ignored a user who had raised VS Code's font size for readability.
         in the one control they type into. */
      font-size: var(--type-body-size);
      line-height: var(--type-body-height);
      min-height: 3em;
      max-height: 200px;
      padding: 0;
      resize: none;
    }
    #userInput::placeholder { color: var(--vscode-input-placeholderForeground, var(--text-secondary)); }

    /* ── Tools row ── */
    .composer-bottom {
      display: flex;
      align-items: center;
      gap: 2px;
      min-width: 0;
      padding: 6px 8px 8px;
    }

    .plus-btn {
      background: none;
      border: none;
      border-radius: var(--corner-control);
      color: var(--text-secondary);
      cursor: pointer;
      font-size: 16px;
      height: var(--control-md);
      width: var(--control-md);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      transition: background var(--duration-instant) var(--curve-standard), color var(--duration-instant) var(--curve-standard);
      line-height: 1;
    }
    .plus-btn .codicon { font-size: 16px; }
    .plus-btn:hover,
    .plus-btn[aria-expanded="true"] { background: var(--composer-fill); color: var(--text-primary); }

    /* Model picker pill. The model name is the one word a user cannot infer
       from anywhere else in the composer, so it holds its width and the effort
       suffix and the mode chip give theirs up first. */
    .model-pill {
      display: inline-flex;
      align-items: center;
      background: none;
      border: none;
      border-radius: var(--corner-control);
      color: var(--text-secondary);
      cursor: pointer;
      flex: 0 1 auto;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      font-weight: 400;
      height: var(--control-md);
      padding: 0 4px 0 8px;
      white-space: nowrap;
      min-width: 54px;
      max-width: 200px;
      margin-inline-start: auto;
      overflow: hidden;
      transition: background var(--duration-instant) var(--curve-standard), color var(--duration-instant) var(--curve-standard);
    }
    .model-pill::after, .controls-summary::after {
      content: '\\eab4' / '';
      font-family: codicon;
      font-size: 14px;
      line-height: 1;
      color: var(--text-secondary);
      flex-shrink: 0;
      margin-inline-start: 2px;
    }
    .model-pill-name {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* A flex item drops the leading space of " medium"; pre keeps it. */
    .model-pill-effort { flex-shrink: 0; white-space: pre; color: var(--text-secondary); }
    .model-pill:hover,
    .model-pill[aria-expanded="true"] { background: var(--composer-fill); color: var(--text-primary); }
    .model-pill:hover .model-pill-effort,
    .model-pill[aria-expanded="true"] .model-pill-effort { color: inherit; }

    #sendBtn, #stopBtn {
      flex-shrink: 0;
      align-items: center;
      justify-content: center;
      width: var(--control-md);
      height: var(--control-md);
      margin-inline-start: 6px;
      border: 1px solid var(--control-border);
      border-radius: var(--corner-control);
      cursor: pointer;
      transition: background var(--duration-quick) var(--curve-standard);
    }
    #sendBtn {
      display: flex;
      background: var(--accent-teal);
      color: var(--button-text);
    }
    #sendBtn:hover:not(:disabled) { background: var(--vscode-button-hoverBackground, var(--accent-teal)); }
    #sendBtn:disabled {
      background: var(--composer-fill-strong);
      color: var(--text-secondary);
      cursor: default;
    }
    #sendBtn::before {
      content: '\\eaa1';
      font-size: 16px;
      font-weight: 400;
      font-family: codicon;
    }
    #sendBtn .send-action-label { display: none; }

    /* While a reply runs, Stop holds the corner in ink with a solid square; Send
       joins it, before it, with the first letter typed. */
    #stopBtn { display: none; background: var(--text-primary); color: var(--bg-base); }
    #stopBtn.visible { display: inline-flex; }
    #stopBtn::before { content: ''; width: 9px; height: 9px; border-radius: 2px; background: currentColor; }
    .composer-card.is-streaming #sendBtn.follow-up { width: var(--control-md); min-width: 0; padding: 0; }
    .composer-card.is-streaming #sendBtn:disabled { display: none; }

    .context-usage {
      display: none;
      min-width: 0;
      overflow: hidden;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      font-variant-numeric: tabular-nums;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    /* A small ring as soon as it is known; the number joins it once there is
       something to act on. Its name and tooltip always carry the full figures. */
    .context-usage.visible { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; }
    .context-usage.visible[role='meter']:not(.is-high):not(.is-critical) { font-size: 0; gap: 0; }
    .context-usage.visible::before {
      content: "";
      inline-size: 14px;
      block-size: 14px;
      border-radius: 50%;
      background-image: conic-gradient(currentColor calc(var(--context-pct, 0) * 1%), var(--bg-control-hover) 0);
      mask: radial-gradient(circle, transparent 4.5px, currentColor 5px);
      flex-shrink: 0;
    }
    .context-usage.is-high { color: var(--caution); }
    .context-usage.is-critical { color: var(--error); }

    .follow-up-status {
      display: none;
      min-width: 0;
      overflow: hidden;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .follow-up-status.visible { display: inline; }
    .follow-up-status.error { color: var(--error); }
    #dictationBtn[hidden], #dictationStatus:empty { display: none; }
    #dictationStatus { display: inline; white-space: normal; }

    /* ── Plus-menu popover ── */
    .plus-menu {
      display: none;
      position: absolute;
      bottom: calc(100% + 6px);
      left: 10px;
      background: var(--bg-popover);
      border: 1px solid var(--vscode-contrastBorder, var(--vscode-widget-border, var(--edge)));
      border-radius: var(--corner-menu);
      box-shadow: var(--elevation-2);
      width: min(300px, calc(100vw - 20px));
      z-index: var(--z-dropdown);
      max-height: min(480px, var(--menu-room, 50vh));
      overflow-y: auto;
      overscroll-behavior: contain;
      padding: 5px;
    }
    .plus-menu.open { display: block; }

    .plus-menu-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 8px;
      min-height: var(--control-lg);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      color: var(--text-secondary);
      cursor: pointer;
      transition: background var(--duration-instant);
      width: 100%;
      border: 0;
      border-radius: var(--corner-control);
      background: transparent;
      text-align: left;
      font-family: inherit;
    }
    .plus-menu-item:hover { background: var(--bg-overlay); color: var(--text-primary); }
    .plus-menu-item:focus-visible { outline-offset: -2px; }
    .plus-menu-item[disabled] { cursor: default; }
    .plus-menu-item[disabled] .plus-menu-title { color: var(--text-secondary); }
    .plus-menu-item[disabled]:hover { background: transparent; color: var(--text-secondary); }
    .plus-menu-item[hidden] { display: none; }
    .plus-menu-item[aria-checked="true"] {
      background: var(--vscode-list-activeSelectionBackground);
      color: var(--vscode-list-activeSelectionForeground);
    }
    .plus-menu-item .pm-icon { font-size: 16px; flex-shrink: 0; }
    .plus-menu-item:has(.plus-menu-description:not(:empty)) { align-items: flex-start; }
    .plus-menu-label {
      color: var(--text-secondary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      font-weight: 600;
      padding: 5px 8px 7px;
    }
    .plus-menu-copy {
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 1px;
    }
    .plus-menu-title {
      color: var(--text-primary);
      font-weight: 500;
      line-height: var(--type-label-height);
    }
    .plus-menu-description {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .plus-menu-divider {
      border-top: 1px solid var(--border);
      margin: 5px 3px;
    }

    /* ── Model popover ── */
    .model-popover {
      display: none;
      position: absolute;
      right: 10px;
      bottom: calc(100% + 6px);
      width: min(320px, calc(100vw - 20px));
      /* It opens upward, so it is as tall as the room above the message box and never cut at the top. */
      max-height: min(480px, var(--menu-room, 50vh));
      overflow-y: auto;
      background: var(--bg-popover);
      border: 1px solid var(--vscode-contrastBorder, var(--vscode-widget-border, var(--edge)));
      border-radius: var(--corner-menu);
      box-shadow: var(--elevation-3);
      z-index: var(--z-popover);
      padding: 6px;
    }
    #controlsPopover { right: auto; left: 10px; }
    .model-popover.open { display: block; }
    #modelPopover.open { display: flex; flex-direction: column; overflow: hidden; }
    #modelPopover > * { flex-shrink: 0; }
    #modelPopover > .model-sheet__list { flex: 0 1 auto; min-height: 0; overflow-y: auto; }
    .model-popover__group {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 9px 8px 5px;
    }
    .model-popover__group-title {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      font-weight: 700;
    }
    .model-popover__group-description {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      font-weight: 400;
      line-height: var(--type-caption-height);
    }
    .model-popover__option {
      width: 100%;
      border: 0;
      border-radius: var(--corner-field);
      background: transparent;
      color: var(--text-primary);
      cursor: pointer;
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 8px;
      text-align: left;
      transition: background var(--duration-instant) var(--curve-standard);
    }
    /* The chosen row carries a check; keyboard focus carries the fill and the
       focus ring. One outline per menu, never two. */
    .model-popover__option { position: relative; padding-inline-end: 28px; }
    .model-popover__option--icon { display: grid; grid-template-columns: 16px minmax(0, 1fr); column-gap: 10px; row-gap: 2px; }
    .model-popover__icon { grid-row: 1 / span 2; align-self: start; font-size: 16px; color: var(--text-secondary); }
    .model-popover__option:hover { background: var(--bg-overlay); }
    .model-popover__option:focus-visible {
      background: var(--bg-overlay);
      outline-offset: -2px;
    }
    .model-popover__option[aria-checked="true"]::after {
      content: "";
      position: absolute;
      inset-inline-end: 12px;
      inset-block-start: 12px;
      inline-size: 4px;
      block-size: 8px;
      border-inline-end: 2px solid currentColor;
      border-block-end: 2px solid currentColor;
      transform: rotate(45deg);
    }
    .model-popover__option:disabled {
      cursor: default;
      opacity: 0.62;
    }
    .model-popover__option:disabled:hover { background: transparent; }
    .model-popover__label {
      font-size: var(--type-label-size);
      font-weight: 600;
      line-height: var(--type-label-height);
    }
    .model-popover__description {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .model-popover__empty {
      color: var(--text-secondary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      padding: 10px;
    }

    /* Model picker: the AGI Mobile sheet's layout in the sidebar's popover. */
    .model-sheet__card { margin-bottom: 4px; }
    .model-sheet__option,
    .model-sheet__row {
      width: 100%;
      border: 0;
      border-radius: var(--corner-control);
      background: transparent;
      color: var(--text-primary);
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 10px;
      text-align: start;
      transition: background var(--duration-instant) var(--curve-standard);
    }
    .model-sheet__option { min-height: 32px; padding: 0 8px; }
    .model-sheet__row { min-height: 44px; padding: 5px 8px; }
    .model-sheet__row--nested { padding-inline-start: 34px; }
    .model-sheet__option:hover,
    .model-sheet__row:hover,
    .model-sheet__more:hover,
    .model-sheet__option:focus-visible,
    .model-sheet__row:focus-visible,
    .model-sheet__more:focus-visible { background: var(--bg-overlay); outline-offset: -2px; }
    .model-sheet__effort {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 6px -6px -6px;
      padding: 10px 14px 12px;
      border-top: 1px solid var(--border);
      background: var(--bg-popover);
    }
    .model-sheet__effort-title { color: var(--text-secondary); font-size: var(--type-caption-size); line-height: var(--type-caption-height); }
    .model-sheet__levels { display: flex; flex-wrap: wrap; gap: 4px; }
    .model-sheet__level {
      min-height: var(--control-md);
      padding: 0 10px;
      border: 0;
      border-radius: var(--corner-control);
      background: none;
      color: var(--text-secondary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
    }
    .model-sheet__level:hover { background: var(--bg-overlay); color: var(--text-primary); }
    .model-sheet__level[aria-checked='true'] { background: var(--bg-control-hover); color: var(--text-primary); }
    .model-sheet__row:disabled { cursor: default; opacity: 0.62; }
    .model-sheet__row:disabled:hover { background: transparent; }
    .model-sheet__option-label {
      flex: 1;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .model-sheet__option-value {
      color: var(--text-secondary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .model-sheet__chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 2px 10px 10px;
    }
    .model-sheet__chip {
      border: 1px solid var(--control-border);
      border-radius: 999px;
      background: var(--bg-overlay);
      color: var(--text-secondary);
      cursor: pointer;
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      padding: 3px 10px;
    }
    .model-sheet__chip.is-on {
      border-color: var(--text-primary);
      color: var(--bg-base);
      background: var(--text-primary);
    }
    .model-sheet__chip:focus-visible { outline: 1px solid var(--vscode-focusBorder); }
    .model-sheet__search {
      display: flex;
      align-items: center;
      gap: 8px;
      height: 32px;
      padding: 0 10px;
      margin-bottom: 4px;
      border: 1px solid var(--edge);
      border-radius: var(--corner-field);
      color: var(--text-secondary);
      background: var(--bg-elevated);
    }
    .model-sheet__search:focus-within { border-color: var(--field-edge-active); }
    .model-sheet__search input {
      flex: 1;
      min-width: 0;
      border: 0;
      outline: none;
      background: transparent;
      color: var(--text-primary);
      font: inherit;
      font-size: var(--type-label-size);
    }
    .model-sheet__search input::placeholder { color: var(--text-secondary); opacity: 1; }
    .model-sheet__search input::-webkit-search-cancel-button { display: none; }
    .model-sheet__section {
      display: flex;
      flex-direction: column;
      gap: 2px;
      margin-top: 4px;
      padding: 10px 8px 4px;
      border-top: 1px solid var(--border);
    }
    .model-sheet__section-title {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      font-weight: 600;
    }
    .model-sheet__section-description {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .model-sheet__line-head { display: flex; align-items: center; }
    .model-sheet__line-head > .model-sheet__row { flex: 1; min-width: 0; }
    .model-sheet__more {
      flex-shrink: 0;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border: 0;
      border-radius: var(--corner-control);
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
    }
    .model-sheet__text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
    }
    .model-sheet__label {
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .model-sheet__description {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .model-sheet__mark {
      flex-shrink: 0;
      width: 16px;
      height: 16px;
      fill: currentColor;
      color: var(--text-secondary);
      font-size: 16px;
      line-height: 1;
    }
    .model-sheet__chevron,
    .model-sheet__check {
      flex-shrink: 0;
      width: 16px;
      height: 16px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .model-sheet__check { color: var(--text-primary); }

    /* ── Code blocks ── */
    /* Code blocks use the same host-derived surface/text aliases as the chat,
       with AGI fallbacks for compatible hosts that omit those colour tokens. */
    pre { background: var(--bg-elevated); border: 1px solid var(--vscode-contrastBorder, transparent); border-radius: var(--corner-control); padding: 12px; overflow-x: auto; margin: 8px 0; }
    code { font-family: var(--type-code-family); font-size: var(--type-code-size); line-height: var(--type-code-height); }
    pre code { color: var(--text-primary); }
    :not(pre) > code { background: var(--bg-overlay); padding: 2px 5px; border-radius: var(--corner-compact); color: var(--text-primary); }
    strong { font-weight: 600; }
    em { font-style: italic; }
    del { text-decoration: line-through; opacity: 0.6; }
    h2, h3, h4 { margin: 8px 0 4px; font-weight: 600; }
    h2 { font-size: var(--type-h2-size); line-height: var(--type-h2-height); } h3 { font-size: var(--type-h3-size); line-height: var(--type-h3-height); } h4 { font-size: var(--type-body-size); line-height: var(--type-body-height); }
    hr { border: none; border-top: 1px solid var(--border); margin: 8px 0; }
    [data-math="display"] {
      display: block;
      max-width: 100%;
      overflow-x: auto;
      overflow-y: hidden;
      padding-block: 2px;
      text-align: center;
    }
    .message.assistant:has(> :is(p, ul, ol, h2, h3, h4, blockquote, pre, .code-block-wrapper, .message-table-scroll)) { white-space: normal; }
    .message.assistant > p { white-space: pre-line; }
    .message.assistant > * + :is(p, ul, ol, blockquote, .code-block-wrapper, .message-table-scroll) { margin-top: 10px; }
    .message.assistant > * + :is(h2, h3, h4) { margin-top: 18px; }
    .message.assistant li + li { margin-top: 4px; }
    .message-table-scroll { max-width: 100%; margin: 0; overflow-x: auto; }
    .message-table-scroll:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: -1px; }
    .message table { border-collapse: collapse; white-space: normal; overflow-wrap: normal; word-break: normal; }
    .message th, .message td { padding: 6px 16px 6px 0; text-align: left; vertical-align: top; border-bottom: 1px solid var(--edge); }
    .message th { font-weight: 500; white-space: nowrap; color: var(--text-secondary); }
    li { margin-left: 16px; list-style: disc; }
    li[data-task-item] { list-style: none; }
    li[data-task-item] [role="checkbox"] { margin-inline-end: 0.4em; }
    ol > li { list-style: decimal; }
    blockquote { border-left: 1px solid var(--edge); padding-left: 8px; color: var(--text-secondary); margin: 6px 0; }
    .code-block-wrapper { position: relative; border: 1px solid var(--vscode-contrastBorder, transparent); border-radius: var(--corner-field); background: var(--bg-elevated); overflow: hidden; }
    .code-block-wrapper pre { margin: 0; border: 0; border-radius: 0; padding: 4px 12px 12px; background: transparent; }
    .code-block-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: var(--control-md); padding: 4px 6px 0 12px; }
    .code-block-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
    .code-lang { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: var(--type-code-family); font-size: var(--type-caption-size); line-height: var(--type-caption-height); color: var(--text-secondary); }
    .explain-btn { background: transparent; border: 0; border-radius: var(--corner-compact); color: var(--text-secondary); font-size: var(--type-label-size); line-height: var(--type-label-height); padding: 2px 8px; cursor: pointer; }
    .explain-btn:hover { background: var(--hover); color: var(--text-primary); }
    .diff-add { display: inline-block; min-width: 100%; background: var(--vscode-diffEditor-insertedLineBackground, var(--vscode-diffEditor-insertedTextBackground)); }
    .diff-del { display: inline-block; min-width: 100%; background: var(--vscode-diffEditor-removedLineBackground, var(--vscode-diffEditor-removedTextBackground)); }
    .diff-hunk { color: var(--vscode-textLink-foreground); }
    .diff-file { color: var(--text-secondary); font-weight: 600; }
    .copy-btn, .apply-btn { background: transparent; border: 0; border-radius: var(--corner-compact); color: var(--text-secondary); font-size: var(--type-label-size); line-height: var(--type-label-height); padding: 2px 8px; cursor: pointer; }
    /* Hover keeps background and foreground on the same host/fallback aliases. */
    .copy-btn:hover { background: var(--hover); color: var(--text-primary); }
    /* Always visible in the header, so every action is quiet text; Apply is the
       one in the primary text colour. */
    .apply-btn { color: var(--text-primary); }
    .apply-btn:hover { background: var(--hover); }

    /* ── Composer controls row ── */
    .composer-controls {
      display: flex;
      align-items: center;
      gap: 5px;
      flex-wrap: wrap;
    }

    .controls-summary, .model-chip {
      background: none;
      border: none;
      border-radius: var(--corner-pill);
      color: var(--text-secondary);
      cursor: pointer;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      font-weight: 500;
      height: var(--control-md);
      padding: 0 8px;
      transition: color var(--duration-quick) var(--curve-standard),
                  background var(--duration-quick) var(--curve-standard);
      white-space: nowrap;
      min-width: 0;
      max-width: 140px;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .controls-summary:hover, .model-chip:hover,
    .controls-summary[aria-expanded="true"] {
      color: var(--text-primary);
      background: var(--composer-fill, var(--hover));
    }
    .controls-summary {
      flex-shrink: 0;
      min-width: 36px;
      max-width: 170px;
      padding: 0 4px 0 6px;
      border-radius: var(--corner-control);
      font-weight: 400;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }
    .controls-summary::after { margin-inline-start: -2px; }
    .controls-summary__icon { flex-shrink: 0; font-size: 16px; }
    .controls-summary__label {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .chip-separator {
      flex: 1;
    }

    #sessionIdentity,
    #usageMeterBanner,
    #usageMeterCollapsed,
    #meterBuckets,
    #meterCloudIcon,
    #meterBarWrap,
    #upgradeBtn { display: none; }

    /* ── Usage meter banner ── */
    .usage-meter-banner {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      /* Backstop: even with every child shrinking correctly, a pathological
       * string must clip inside the panel rather than force the whole webview
       * into horizontal scroll. */
      overflow: hidden;
      background: var(--bg-elevated);
      border-bottom: 1px solid var(--border);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      color: var(--text-secondary);
      flex-shrink: 0;
      min-height: 30px;
      transition: background var(--duration-quick) var(--curve-standard);
    }

    .usage-meter-banner.warn {
      /* The warning colour is the border only: host warning foregrounds fall
         under 4.5:1 on light themes, so the words stay in the foreground colour. */
      background: var(--bg-elevated);
      border-bottom-color: var(--warning-border);
      color: var(--text-primary);
    }
    .usage-meter-banner.warn .usage-reset { color: inherit; opacity: 0.85; }

    .usage-bucket-list {
      list-style: none;
      margin: 0;
      padding: 4px 12px 8px;
      background: var(--bg-elevated);
      border-bottom: 1px solid var(--border);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      color: var(--text-secondary);
      flex-shrink: 0;
      overflow: hidden;
    }

    .usage-bucket-row {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 0 6px;
      min-width: 0;
      padding: 2px 0;
    }

    .usage-bucket-row.binding { color: var(--text-primary); font-weight: 600; }

    .path-link {
      color: var(--link);
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .path-link:hover,
    .path-link:focus-visible { color: var(--link-active); }

    .usage-credit-row {
      border-top: 1px solid var(--border);
      margin-top: 4px;
      padding-top: 4px;
    }

    .usage-credit-topup {
      background: none;
      border: none;
      color: var(--link);
      cursor: pointer;
      font: inherit;
      padding: 0 0 0 6px;
      text-decoration: underline;
      text-underline-offset: 2px;
    }

    .usage-credit-topup:hover,
    .usage-credit-topup:focus-visible { color: var(--link-active); }

    .usage-bucket-label {
      flex: 1 1 auto;
      min-width: 0;
    }

    .usage-bucket-remaining { flex-shrink: 0; }

    .usage-bucket-reset {
      min-width: 0;
      margin-left: auto;
      opacity: 0.7;
    }

    .usage-meter-collapsed {
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 4px 12px;
      background: var(--bg-elevated);
      border-bottom: 1px solid var(--border);
      flex-shrink: 0;
    }

    .usage-meter-bar-wrap {
      flex: 1;
      min-width: 0;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .usage-progress {
      flex: 1;
      height: 4px;
      background: var(--vscode-editorWidget-border);
      border-radius: var(--corner-detail);
      overflow: hidden;
    }

    .usage-progress-fill {
      height: 100%;
      border-radius: var(--corner-detail);
      transition: width var(--duration-moved) var(--curve-standard), background var(--duration-moved) var(--curve-standard);
    }

    /*
     * The words wrap, and only the icons and the two buttons below hold their
     * width: in a narrow sidebar an ellipsis hid the percentage, and text that
     * could not shrink pushed Upgrade and the collapse × off the right edge.
     */
    .usage-line {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .usage-reset {
      color: var(--text-secondary);
      opacity: 0.7;
    }

    .upgrade-btn {
      background: var(--accent-terra);
      border: none;
      border-radius: var(--corner-field);
      color: var(--accent-terra-foreground);
      cursor: pointer;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      font-weight: 700;
      padding: 2px 8px;
      flex-shrink: 0;
      transition: opacity var(--duration-quick);
    }
    .upgrade-btn:hover { opacity: 0.85; }

    .meter-dismiss-btn, .meter-restore-btn {
      background: none;
      border: none;
      color: var(--text-secondary);
      cursor: pointer;
      font-size: var(--type-label-size);
      /* Was padding 0 2px, giving a ~13px hit area. Pad to a 24px square.
         the minimum comfortable target, without changing the glyph size. */
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 24px;
      min-height: var(--control-sm);
      padding: 0 4px;
      line-height: 1;
      transition: color var(--duration-instant);
      flex-shrink: 0;
    }
    .meter-dismiss-btn:hover, .meter-restore-btn:hover { color: var(--text-primary); }


    /* ── @mention dropdown ── */
    .input-wrapper { position: relative; flex: 1; }
    .mention-dropdown {
      position: absolute;
      bottom: calc(100% + 6px);
      left: 0;
      right: 0;
      padding: 4px;
      background: var(--bg-popover);
      border: 1px solid var(--vscode-contrastBorder, var(--vscode-widget-border, var(--edge)));
      border-radius: var(--corner-menu);
      box-shadow: var(--elevation-2);
      max-height: min(264px, var(--menu-room, 50vh));
      overflow-y: auto;
      display: none;
      z-index: var(--z-dropdown);
    }
    .mention-dropdown.visible { display: block; }
    .mention-item .codicon { flex-shrink: 0; font-size: 16px; }
    .mention-item__name { flex: 0 1 auto; min-width: 0; color: var(--text-primary); overflow: hidden; text-overflow: ellipsis; }
    .mention-item__place { flex: 0 1000 auto; min-width: 0; font-size: var(--type-caption-size); overflow: hidden; text-overflow: ellipsis; }
    .mention-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 6px 10px;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      cursor: pointer;
      color: var(--text-secondary);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .mention-item.selected, .mention-item:hover {
      background: var(--bg-overlay);
      color: var(--text-primary);
    }

    /* ── Inline tool-call (design-spec §4) ── */
    .activity-group {
      margin-bottom: 4px;
      /* #messages is a column flex container, so a tall child is squeezed and
         its opened rows would be cut off. */
      flex-shrink: 0;
    }
    .activity-group__summary {
      display: grid;
      grid-template-columns: 16px auto minmax(0, 1fr) 14px;
      align-items: center;
      gap: 8px;
      width: 100%;
      min-height: 30px;
      padding: 0 4px;
      border: 0;
      border-radius: var(--corner-control);
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      font: inherit;
      text-align: left;
    }
    .activity-group--collapsed { margin-bottom: 0; }
    .activity-group__summary:hover { background: var(--hover); color: var(--text-primary); }
    .activity-group__summary:focus-visible { outline-offset: -2px; }
    .activity-group__icon { font-size: 16px; }
    .activity-group[data-status='working'] .activity-group__icon {
      animation: tool-spin var(--duration-spin) linear infinite;
    }
    .activity-group[data-status='error'] .activity-group__icon {
      color: var(--error);
    }
    .activity-group__title {
      min-width: 0;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .activity-group[data-status='working'] .activity-group__title { color: var(--text-primary); }
    .activity-group__meta {
      min-width: 0;
      overflow: hidden;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    /* A finished group says in its title what was done; the count stays for a
       screen reader and comes back into view when something failed. */
    .activity-group[data-status='done'][data-described] .activity-group__meta {
      position: absolute;
      width: 1px;
      height: 1px;
      clip-path: inset(50%);
    }
    .activity-group[data-status='done'][data-described] .activity-group__summary {
      grid-template-columns: 16px minmax(0, 1fr) 14px;
    }
    .activity-group__chevron {
      color: var(--text-secondary);
      font-size: 14px;
      transition: transform var(--duration-quick) var(--curve-standard);
    }
    .activity-group--collapsed .activity-group__chevron { transform: rotate(-90deg); }
    .activity-group__body {
      display: flex;
      flex-direction: column;
      gap: 1px;
      padding: 0 0 4px;
    }
    .activity-group--collapsed .activity-group__body { display: none; }
    .tool-call-stack { display: block; }

    .tool-call {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .tool-call__line { display: flex; align-items: center; gap: 2px; min-width: 0; }
    .tool-call__bar {
      display: flex;
      align-items: center;
      gap: 8px;
      flex: 1;
      min-width: 0;
      min-height: 28px;
      padding: 0 4px;
      cursor: pointer;
      user-select: none;
      border: 0;
      border-radius: var(--corner-control);
      transition: background var(--duration-instant) var(--curve-standard);
      background: transparent;
      color: var(--text-secondary);
      font-family: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      text-align: left;
    }
    .tool-call__bar:hover { background: var(--hover); }
    .tool-call__open { flex-shrink: 0; color: var(--text-secondary); }

    .tool-call__icon {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
      color: var(--text-secondary);
      font-size: 16px;
      line-height: 1;
    }
    .progress-event.tool-call--pending .tool-call__icon { animation: tool-spin var(--duration-spin) linear infinite; }
    /* Nothing runs while a question waits for the person. */
    .is-waiting .activity-group .activity-group__icon,
    .is-waiting .progress-event .tool-call__icon { animation: none; }
    @keyframes tool-spin { to { transform: rotate(360deg); } }

    .tool-call--error .tool-call__icon { color: var(--error); }

    /* Tool names are arbitrary-length (MCP servers namespace them, e.g.
     * "mcp__filesystem__read_text_file"). flex-shrink:0 with no ellipsis forced
     * the whole row wider than the panel. The .progress-event variant below
     * already had the right pattern, this is the same rule, un-drifted. */
    .tool-call__label {
      color: var(--text-secondary);
      flex: 0 0 auto;
      max-width: 70%;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .tool-call__summary {
      color: var(--text-primary);
      flex: 0 1 auto;
      min-width: 0;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .tool-call__summary--code { font-family: var(--type-code-family); font-size: var(--type-code-size); }
    .tool-call__folder, .tool-call__time {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      white-space: nowrap;
    }
    .tool-call__folder { flex: 0 1000 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .tool-call__time { flex-shrink: 0; font-variant-numeric: tabular-nums; }
    .tool-call__counts { flex-shrink: 0; color: var(--text-secondary); font-size: var(--type-caption-size); }
    .tool-call__bar .change-counts { margin-inline-start: 0; }
    .tool-call__folder:empty, .tool-call__time:empty, .tool-call__counts:empty, .tool-call__summary:empty { display: none; }
    .is-waiting .activity-group[data-status='working'] .activity-group__meta { visibility: hidden; }

    .tool-call__chevron {
      flex-shrink: 0;
      width: 14px;
      height: 14px;
      color: var(--text-secondary);
      margin-left: auto;
      transition: transform var(--duration-quick) var(--curve-standard);
      font-size: 14px;
      opacity: 0;
    }
    .tool-call__bar:hover .tool-call__chevron,
    .tool-call__bar:focus-visible .tool-call__chevron,
    .tool-call--open .tool-call__chevron { opacity: 1; }
    .tool-call--open .tool-call__chevron { transform: rotate(90deg); }

    .tool-call__body {
      display: none;
      margin: 2px 0 8px;
      font-family: var(--type-code-family);
      font-size: var(--type-code-size);
      line-height: var(--type-code-height);
      color: var(--text-primary);
      white-space: pre-wrap;
      word-break: break-word;
    }
    .tool-call--open .tool-call__body { display: block; }
    .tool-call__section + .tool-call__section { margin-top: 4px; }
    .tool-call__section-label {
      color: var(--text-secondary);
      font-family: var(--vscode-font-family);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      margin-bottom: 2px;
    }
    .tool-call__section--change {
      border: 1px solid var(--edge);
      border-radius: var(--corner-control);
      overflow: hidden;
    }
    .tool-call__section--change .change-file { padding-inline: 12px 8px; border-bottom: 1px solid var(--edge); font-family: var(--vscode-font-family); }
    .tool-call__section--change .change-view:not(:last-child) { border-bottom: 1px solid var(--edge); }
    .change-view--short .change-row:nth-child(n + 11), .change-view--short .change-gap:nth-child(n + 11) { display: none; }
    .change-view__all {
      display: block;
      width: 100%;
      min-height: 28px;
      padding: 0 12px;
      border: 0;
      background: var(--bg-elevated);
      color: var(--text-secondary);
      cursor: pointer;
      font: inherit;
      font-family: var(--vscode-font-family);
      font-size: var(--type-caption-size);
      text-align: start;
    }
    .change-view__all:hover { color: var(--text-primary); background: var(--bg-overlay); }
    .tool-call__payload {
      margin: 0;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .tool-call__code {
      margin: 0;
      padding: 8px 10px;
      border: 1px solid var(--vscode-contrastBorder, transparent);
      border-radius: var(--corner-control);
      background: var(--bg-overlay);
      color: var(--text-primary);
      font-family: var(--type-code-family);
      font-size: var(--type-code-size);
      line-height: var(--type-code-height);
      max-height: 240px;
      overflow-x: hidden;
      overflow-y: auto;
      white-space: pre-wrap;
      word-break: normal;
      overflow-wrap: anywhere;
    }
    .tool-call__exit {
      margin-top: 6px;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .tool-call__exit[data-failed='1'] { color: var(--error); }
    /* What a reply changed, as one box under it: the files with their counts, and the comparison. */
    .turn-changes {
      margin-top: 12px;
      border: 1px solid var(--edge);
      border-radius: var(--corner-surface);
      background: var(--bg-elevated);
      overflow: hidden;
      color: var(--text-primary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .turn-changes__head {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 38px;
      padding: 0 6px 0 12px;
    }
    .turn-changes__summary { font-weight: 600; }
    .turn-changes__head .change-counts { margin-inline-start: 0; }
    .turn-changes__head > :nth-last-child(2):not(.turn-changes__undo, .turn-changes__undone) { margin-inline-end: auto; }
    .turn-changes__files { margin: 0; padding: 0 0 4px; list-style: none; }
    .message .turn-changes__files li { margin: 0; list-style: none; }
    .turn-changes__file {
      padding: 0 12px;
      border: 0;
      background: none;
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      text-align: start;
    }
    .turn-changes__file:hover { background: var(--bg-overlay); }
    .turn-changes__file:focus-visible { outline-offset: -2px; }
    .turn-changes__file .codicon { flex-shrink: 0; font-size: 16px; color: var(--text-secondary); }
    .turn-changes__undo, .turn-changes__undone {
      margin-inline-start: auto;
      padding: 0 8px;
      border: 0;
      border-radius: var(--corner-control);
      background: none;
      color: var(--text-secondary);
      font: inherit;
    }
    .turn-changes__undo { min-height: var(--control-md); cursor: pointer; }
    .turn-changes__undo:hover { background: var(--bg-overlay); color: var(--text-primary); }
    .turn-changes__review {
      min-height: var(--control-md);
      padding: 0 10px;
      border: 1px solid var(--control-border);
      border-radius: var(--corner-control);
      background: var(--bg-overlay);
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
    }
    .turn-changes__review:hover { background: var(--bg-control-hover); }

    .progress-event .tool-call__label {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .progress-event .tool-call__body {
      font-family: var(--vscode-font-family);
      white-space: normal;
      word-break: normal;
      line-height: var(--type-body-small-height);
    }

    /* ── Structured plan visualization ── */
    .subagents {
      border: 1px solid var(--border);
      border-radius: var(--corner-field);
      background: var(--bg-elevated);
      margin: 0 0 8px;
      max-height: 30vh;
      overflow-y: auto;
      font-size: var(--type-body-size);
    }
    .subagents[hidden] { display: none; }
    .subagents > summary {
      cursor: pointer;
      padding: 6px 10px;
      color: var(--text-primary);
    }
    .subagents__list {
      list-style: none;
      margin: 0;
      padding: 0 10px 8px;
      max-block-size: min(14rem, 32vh);
      overflow-y: auto;
    }
    .subagents__list:focus-visible {
      outline: 2px solid var(--vscode-focusBorder, var(--accent-teal));
      outline-offset: -2px;
    }
    .subagents__row { display: flex; align-items: center; gap: 6px; padding: 2px 0; }
    .subagents__title { color: var(--text-primary); flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .subagents__state { color: var(--text-secondary); flex: none; }
    .subagents__action { flex: none; min-height: var(--control-sm); padding-inline: 8px; }
    .side-question {
      border: 1px solid var(--border);
      border-radius: var(--corner-field);
      background: var(--bg-elevated);
      margin: 0 0 8px;
      max-height: 40vh;
      overflow-y: auto;
    }
    .side-question[hidden] { display: none; }
    .side-question__header {
      align-items: center;
      border-bottom: 1px solid var(--border);
      display: flex;
      gap: 7px;
      min-height: 34px;
      padding: 0 4px 0 10px;
    }
    .side-question__title {
      color: var(--text-primary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      font-weight: 600;
      margin: 0;
    }
    .side-question__note {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      margin-left: auto;
    }
    .side-question__question {
      color: var(--text-secondary);
      margin: 8px 10px 0;
      white-space: pre-wrap;
    }
    .side-question__answer { padding: 0 10px 8px; }
    .side-question__answer.is-error { color: var(--error); }
    .plan-card {
      border: 1px solid var(--border);
      border-radius: var(--corner-field);
      background: var(--bg-elevated);
      margin: 8px 0;
      overflow: hidden;
      flex-shrink: 0;
    }
    .plan-card__header {
      align-items: center;
      border-bottom: 1px solid var(--border);
      display: flex;
      gap: 7px;
      min-height: 34px;
      padding: 0 10px;
    }
    .plan-card__title { color: var(--text-primary); font-size: var(--type-label-size); line-height: var(--type-label-height); font-weight: 600; }
    .plan-card__count { color: var(--text-secondary); font-size: var(--type-caption-size); line-height: var(--type-caption-height); margin-left: auto; }
    .plan-card__explanation {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      margin: 0;
      padding: 9px 10px 2px;
    }
    .plan-card__list { list-style: none; margin: 0; padding: 7px; }
    .plan-card__step {
      align-items: flex-start;
      border-radius: var(--corner-control);
      color: var(--text-primary);
      display: flex;
      font-size: var(--type-caption-size);
      gap: 7px;
      line-height: var(--type-caption-height);
      margin: 0;
      padding: 5px 6px;
    }
    .plan-card__step--in-progress {
      background: var(--bg-overlay);
    }
    .plan-card__step--completed { color: var(--text-secondary); }
    .plan-card__status { color: var(--text-secondary); flex: 0 0 13px; text-align: center; }
    .plan-card__step--in-progress .plan-card__status { color: var(--accent-teal); }
    .plan-card__decision { padding: 0 10px 10px; }
    .plan-card__decision .approval-card__actions { flex-wrap: wrap; padding: 0; }
    .approval-card__guidance {
      width: 100%;
      padding: 6px 10px;
      background: var(--vscode-input-background, var(--bg-elevated));
      border: 1px solid var(--edge);
      border-radius: var(--corner-field);
      color: var(--vscode-input-foreground, var(--text-primary));
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .approval-card__guidance::placeholder { color: var(--text-secondary); }
    .approval-card__guidance:focus-visible {
      outline: 1px solid transparent;
      outline-offset: -1px;
      border-color: var(--field-edge-active);
    }
    .plan-card__step--completed .plan-card__status { color: var(--success); }

    /* ── Empty state (design-spec §8) ── */
    .empty-state {
      position: relative;
      isolation: isolate;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 4px;
      min-height: 100%;
      padding: 16px 4px;
      text-align: center;
    }

    .empty-state-mark { display: block; width: 28px; height: 28px; margin-bottom: 8px; object-fit: contain; }
    .empty-state-headline {
      font-size: var(--type-title-size);
      font-weight: 600;
      color: var(--text-primary);
      line-height: var(--type-title-height);
    }

    .empty-state-copy {
      max-width: 34ch;
      color: var(--text-secondary);
      font-size: var(--type-body-small-size);
      line-height: var(--type-body-small-height);
    }

    /* The greeting sits in the middle of the free space; earlier chats and ideas
       wait at the bottom, next to the message box the person is about to use. */
    .empty-state--has-recents { justify-content: flex-start; padding: 16px 0 0; }
    .empty-state--has-recents > .empty-state-mark { margin-top: auto; }
    .empty-state--has-recents > .recent-chats,
    .empty-state--has-recents:not(:has(> .recent-chats)) > .start-suggestions { margin-top: auto; }

    .signin-prompt[hidden] { display: none; }
    .empty-state .recent-chats, .empty-state .start-suggestions { order: 2; }
    .signin-prompt--primary {
      order: 1;
      align-self: center;
      margin-top: 12px;
      padding: 7px 14px;
      border: 1px solid var(--accent-teal);
      border-radius: var(--corner-control);
      background: var(--accent-teal);
      color: var(--button-text);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      font-weight: 600;
      line-height: var(--type-label-height);
    }
    .recent-chats, .start-suggestions {
      align-self: stretch;
      display: flex;
      flex-direction: column;
      gap: 1px;
      margin-bottom: 8px;
      text-align: left;
    }

    .recent-chats-title {
      color: var(--text-secondary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      font-weight: 500;
      padding: 0 6px 4px;
    }

    .recent-chat-row {
      align-items: center;
      background: none;
      border: none;
      border-radius: var(--corner-field);
      color: var(--text-primary);
      cursor: pointer;
      display: flex;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      gap: 8px;
      height: 32px;
      padding: 0 6px;
      text-align: left;
      width: 100%;
    }
    .recent-chat-row:hover { background: var(--hover); }
    .recent-chat-row:focus-visible { outline-offset: -2px; }

    .recent-chat-title {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .recent-chat-age {
      color: var(--text-secondary);
      flex: 0 0 auto;
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }

    .start-suggestions .recent-chat-title { flex: 0 1 auto; max-width: 55%; }
    .recent-chat-detail {
      flex: 1 1 0;
      min-width: 0;
      overflow: hidden;
      text-align: right;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .recent-chats-all {
      align-self: flex-start;
      background: none;
      border: none;
      border-radius: var(--corner-field);
      color: var(--text-secondary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      min-height: 24px;
      padding: 0 6px;
    }
    .recent-chats-all:hover { color: var(--text-primary); background: var(--hover); }

    /* ── Overflow menu ── */
    .header-menu-anchor { position: relative; display: inline-flex; }

    .actions-menu {
      position: absolute;
      top: calc(100% + 6px);
      right: 0;
      z-index: var(--z-popover);
      display: none;
      flex-direction: column;
      min-width: 208px;
      max-height: calc(100vh - 64px);
      overflow-y: auto;
      padding: 4px;
      background: var(--bg-popover);
      border: 1px solid var(--border);
      border-radius: var(--corner-field);
      box-shadow: var(--elevation-2);
    }
    .actions-menu.open { display: flex; }

    .actions-menu-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      min-height: var(--control-md);
      padding: 0 8px;
      background: none;
      border: none;
      border-radius: var(--corner-control);
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-body-size);
      line-height: var(--type-body-height);
      text-align: left;
    }
    .actions-menu-item:hover,
    .actions-menu-item:focus-visible { background: var(--hover); outline-offset: -2px; }
    .actions-menu-item .codicon { color: var(--text-secondary); }
    .actions-menu-item .focus-view-check { margin-inline-start: auto; visibility: hidden; }
    .actions-menu-item[aria-checked='true'] .focus-view-check { visibility: visible; }

    .actions-menu-item__fold { margin-inline-start: auto; }
    .actions-menu-item[aria-expanded='true'] .actions-menu-item__fold { transform: rotate(180deg); }
    .actions-menu-group[hidden] { display: none; }
    .actions-menu-group .actions-menu-item { padding-inline-start: 32px; }

    .actions-menu-separator {
      height: 1px;
      margin: 4px 6px;
      background: var(--border);
    }

    .actions-menu-account {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 6px 8px 2px;
    }
    .actions-menu-account-name {
      color: var(--text-primary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .actions-menu-account-plan { color: var(--text-secondary); font-size: var(--type-caption-size); line-height: var(--type-caption-height); }

    /* ── Sessions sheet ── */
    .sessions-sheet {
      position: absolute;
      inset: 0;
      z-index: var(--z-sheet);
      display: flex;
      flex-direction: column;
      background: var(--bg-base);
    }
    .sessions-sheet[hidden] { display: none; }

    .sessions-sheet-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 44px;
      padding: 8px 10px;
      border-bottom: 1px solid var(--border);
      background: var(--bg-elevated);
    }
    .sessions-sheet-title { margin: 0; font-size: var(--type-body-size); line-height: var(--type-body-height); font-weight: 600; }
    .plan-card__title { margin: 0; font: inherit; }
    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip: rect(0 0 0 0);
      white-space: nowrap;
      border: 0;
    }
    .sessions-sheet-actions { display: flex; align-items: center; gap: 2px; }
    .sessions-sheet-actions .icon-btn[hidden] { display: none; }

    .sessions-sheet-toggle {
      display: flex;
      gap: 2px;
      margin: 8px 10px 0;
      padding: 2px;
      background: var(--bg-elevated);
      border: 1px solid var(--border);
      border-radius: var(--corner-field);
    }
    .sessions-sheet-toggle button {
      flex: 1;
      min-height: var(--control-md);
      background: none;
      border: none;
      border-radius: var(--corner-control);
      color: var(--text-secondary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .sessions-sheet-toggle button[aria-selected='true'] {
      background: var(--bg-control-hover);
      color: var(--text-primary);
    }

    .sessions-sheet-search {
      margin: 8px 10px 0;
      padding: 5px 8px;
      background: var(--vscode-input-background, var(--bg-elevated));
      border: 1px solid var(--vscode-input-border, var(--border));
      border-radius: var(--corner-field);
      color: var(--vscode-input-foreground, var(--text-primary));
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .sessions-sheet-search[hidden] { display: none; }

    .sessions-sheet-list {
      flex: 1;
      overflow-y: auto;
      padding: 8px 6px 12px;
    }

    .sessions-filters {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 12px 0;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
    }
    .sessions-filters[hidden], .sessions-group-filter[hidden],
    .sessions-filters .icon-btn[hidden] { display: none; }
    .sessions-unread-filter { display: flex; align-items: center; gap: 6px; }
    .sessions-group-filter {
      max-width: 55%;
      padding: 4px;
      color: var(--vscode-input-foreground, var(--text-primary));
      background: var(--vscode-input-background, var(--bg-elevated));
      border: 1px solid var(--border);
      border-radius: var(--corner-control);
      font: inherit;
    }
    .sessions-group-controls { display: flex; align-items: center; gap: 4px; min-width: 0; }
    .sessions-group-controls .sessions-group-filter { max-width: 100%; min-width: 0; }
    .sessions-group-controls .icon-btn { flex-shrink: 0; }
    .sessions-sheet-entry {
      display: flex;
      align-items: center;
      position: relative;
      border-radius: var(--corner-field);
    }
    .sessions-sheet-entry:hover, .sessions-sheet-entry:focus-within { background: var(--hover); }
    .sessions-row-actions { display: flex; align-items: center; gap: 0; }
    @media (hover: hover) and (pointer: fine) {
      .sessions-row-actions {
        position: absolute;
        inset-inline-end: 6px;
        inset-block-end: 3px;
        opacity: 0;
        pointer-events: none;
      }
      .sessions-sheet-entry:hover .sessions-row-actions,
      .sessions-sheet-entry:focus-within .sessions-row-actions {
        opacity: 1;
        pointer-events: auto;
        background: var(--bg-base);
        border-radius: var(--corner-control);
      }
      .sessions-row-actions .icon-btn { width: var(--control-sm); height: var(--control-sm); }
      .sessions-sheet-entry:has(.sessions-row-actions):is(:hover, :focus-within) .sessions-sheet-row-meta {
        padding-inline-end: calc(4px + 2 * var(--control-sm));
      }
      .sessions-sheet-entry:has([data-session-pin-id]):is(:hover, :focus-within) .sessions-sheet-row-meta {
        padding-inline-end: calc(4px + 3 * var(--control-sm));
      }
    }
    .sessions-sheet-entry .sessions-sheet-row { flex: 1; min-width: 0; }
    .sessions-sheet-entry .icon-btn { flex-shrink: 0; }
    .sessions-sheet-entry input[type='checkbox'] { margin: 0 4px 0 8px; flex-shrink: 0; }
    .sessions-bulk-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      padding: 6px 12px;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
    }
    .sessions-bulk-actions[hidden] { display: none; }
    .sessions-bulk-actions button {
      padding: 4px 8px;
      border-radius: var(--corner-control);
      border: 1px solid var(--control-border);
      color: var(--text-primary);
      background: var(--bg-overlay);
      font: inherit;
      cursor: pointer;
    }
    .sessions-bulk-actions button:disabled { opacity: .55; cursor: default; }
    .sessions-sheet-row[data-unread='true'] .sessions-sheet-row-title { font-weight: 650; }
    .sessions-sheet-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: baseline;
      column-gap: 8px;
      row-gap: 2px;
      width: 100%;
      min-height: var(--control-lg);
      padding: 6px 8px;
      background: none;
      border: none;
      border-radius: var(--corner-field);
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-body-size);
      line-height: var(--type-body-height);
      text-align: start;
    }
    .sessions-sheet-row:focus-visible { outline-offset: -2px; }
    .sessions-sheet-row-title,
    .sessions-sheet-row-meta,
    .sessions-sheet-row-snippet {
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .sessions-sheet-row-age, .sessions-sheet-row-meta, .sessions-sheet-row-snippet {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .sessions-sheet-row-age { white-space: nowrap; }
    .sessions-sheet-row-meta, .sessions-sheet-row-snippet { grid-column: 1 / -1; }
    .sessions-sheet-row-branch { font-family: var(--type-code-family); }
    .sessions-sheet-empty {
      padding: 16px 10px;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      text-align: center;
    }

    /* ── Slash commands ── */
    .slash-menu {
      position: absolute;
      bottom: calc(100% + 6px);
      left: 0;
      z-index: var(--z-dropdown);
      display: none;
      flex-direction: column;
      width: min(320px, 100%);
      max-height: min(360px, calc(100vh - 140px));
      overflow: hidden;
      padding: 4px;
      background: var(--bg-popover);
      border: 1px solid var(--vscode-contrastBorder, var(--vscode-widget-border, var(--edge)));
      border-radius: var(--corner-menu);
      box-shadow: var(--elevation-2);
    }
    .slash-menu.open { display: flex; }
    .slash-menu-list {
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow-y: auto;
    }
    .slash-menu-item {
      display: flex;
      align-items: baseline;
      gap: 8px;
      width: 100%;
      min-height: var(--control-md);
      padding: 0 8px;
      background: none;
      border: none;
      border-radius: var(--corner-control);
      color: var(--text-primary);
      cursor: pointer;
      font: inherit;
      font-size: var(--type-body-size);
      line-height: var(--type-body-height);
      text-align: left;
    }
    .slash-menu-item.highlighted,
    .slash-menu-item:focus-visible { background: var(--hover); outline-offset: -2px; }
    .slash-menu-item-name { font-weight: 600; }
    .slash-menu-item-description {
      color: var(--text-secondary);
      flex: 1;
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .slash-menu-empty { padding: 8px; color: var(--text-secondary); font-size: var(--type-caption-size); line-height: var(--type-caption-height); }

    /* ── Composer status line ── */
    /* Under the box, quieter: where this chat runs, what it is doing, how full it is. */
    .composer-status {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 24px;
      min-width: 0;
      padding: 5px 8px 0;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .context-shorten {
      margin-inline-start: auto;
      padding: 2px 4px;
      border: 0;
      border-radius: var(--corner-control);
      background: none;
      cursor: pointer;
    }
    .context-shorten:hover { background: var(--bg-overlay); }
    .context-shorten[hidden] { display: none; }

    .composer-status-signin {
      flex-shrink: 0;
      padding: 0;
      border: 0;
      background: none;
      color: var(--vscode-textLink-foreground, var(--accent-teal));
      cursor: pointer;
      font: inherit;
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
    }
    .composer-status-signin[hidden] { display: none; }
    .composer-status-signin:hover { text-decoration: underline; }
    .plus-btn:disabled,
    .model-pill:disabled,
    .controls-summary:disabled {
      opacity: 0.42;
      cursor: not-allowed;
    }
    .plus-btn:disabled:hover,
    .model-pill:disabled:hover,
    .controls-summary:disabled:hover {
      color: var(--text-secondary);
      background: var(--bg-elevated);
    }

    /*
     * VS Code sidebars commonly render at 260–400 px. A single Controls summary
     * keeps mode and effort visible without pushing Send outside the composer.
     */
    /* The mode decides whether AGI asks first, so its name gives way last: only
       in a panel narrower than VS Code's own default width. */
    @media (max-width: 290px) {
      .controls-summary__label { display: none; }
    }

    @media (max-width: 340px) {
      /* Effort is one click away in the mode chip's popover; the model name is not. */
      .model-pill-effort { display: none; }
    }

    @media (max-width: 400px) {
      .subagents__row:has(.subagents__action) {
        display: grid;
        grid-template-columns: minmax(0, 1fr) auto;
        row-gap: 2px;
      }
      .subagents__row:has(.subagents__action) .subagents__title { grid-column: 1 / -1; }
    }

    /* A default-width sidebar (about 300 px) has room for the boundary, the
       account and plan, and the actions only if the duplicates give way: the
       composer's model pill already names the provider of a your-key route, so
       the pill keeps the boundary word whole instead of "Your key · Anthro…".
       Settings lives in VS Code's view title gear and in More, never in a
       second header gear. */
    @media (max-width: 380px) {
      #sessionIdentitySeparator, #sessionProviderLabel { display: none; }
    }

    /* What AGI asks about comes before room to write in a panel this low. */
    @media (max-height: 460px) {
      body.is-waiting .composer-status, body.is-waiting #editorContextStrip { display: none; }
      .approval-card__actions { position: sticky; bottom: 0; background: var(--bg-elevated); }
      body.is-waiting #messages { padding-block: 0; }
      body.is-waiting #userInput:placeholder-shown { min-height: calc(var(--type-body-height) + 8px); height: calc(var(--type-body-height) + 8px) !important; }
      #modelPopover.open { display: block; overflow-y: auto; }
      #modelPopover > .model-sheet__list { overflow: visible; }
    }

    @media (max-width: 360px) {
      .tool-call__bar:has(.change-counts) .tool-call__folder { display: none; }
    }

    @media (max-width: 340px) {
      .composer-bottom { gap: 0; padding-inline: 4px; }
      .brand-mark { display: none; }
      .header { padding-inline: 8px; }
      .header-left { gap: 4px; max-width: calc(100% - 92px); overflow: hidden; }
      .header-actions { gap: 0; }
      .session-identity { max-width: calc(100vw - 136px); }
    }

    @media (max-width: 280px) {
      .composer-bottom { flex-wrap: wrap; }
      .header-account[data-state='signed-in'] .header-account__label { display: none; }
      .header-account[data-state='signed-in'] { padding-inline: 4px; }
      .model-pill { flex: 1 1 0; }
    }

    .answer-surface-email, .answer-surface-writing { min-width: 0; margin-block: 12px; }
    .answer-surface-email > h3, .answer-surface-writing > h3 {
      margin: 0 0 8px;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      font-weight: 500;
      line-height: var(--type-caption-height);
    }
    .answer-surface-email .answer-copy {
      max-width: 100%;
      padding: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      font: inherit;
      line-height: var(--type-body-height);
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      word-break: normal;
    }
    .answer-surface-email .answer-copy code { padding: 0; background: transparent; font: inherit; white-space: inherit; }
    .answer-surface-writing textarea {
      display: block;
      width: 100%;
      min-width: 0;
      min-height: 8em;
      padding: 8px 10px;
      resize: vertical;
      border: 1px solid var(--vscode-input-border, var(--border));
      border-radius: var(--corner-field);
      background: var(--vscode-input-background, var(--bg-elevated));
      color: var(--vscode-input-foreground, var(--text-primary));
      font: inherit;
      line-height: var(--type-body-height);
    }
    .answer-surface-writing textarea:focus-visible { outline: 2px solid var(--vscode-focusBorder, var(--accent-teal)); outline-offset: 2px; }
    .answer-surface-writing > .answer-preview-note {
      margin: 8px 0 0;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .answer-surface-email > .surface-copy, .answer-surface-writing > .surface-copy {
      min-height: var(--control-md);
      margin-top: 8px;
      padding: 4px 8px;
      border: 1px solid var(--control-border);
      border-radius: var(--corner-control);
      background: var(--bg-overlay);
      color: var(--text-secondary);
      font: inherit;
      font-size: var(--type-caption-size);
      cursor: pointer;
    }

    @media (hover: none) {
      .message-actions, .copy-btn, .apply-btn, .explain-btn { opacity: 1; }
    }

    @media (pointer: coarse) {
      :root { --control-sm: 44px; --control-md: 44px; --control-lg: 44px; }
      button, [role='menuitem'] { min-block-size: 44px; min-inline-size: 44px; }
      .header { gap: 8px; }
      .header-left { flex: 1 1 0; max-width: none; }
      .header-actions { gap: 2px; }
      .header-actions .icon-btn { flex-shrink: 0; }
      .composer-bottom { flex-wrap: wrap; row-gap: 6px; }
      .controls-summary { min-width: 44px; }
      .code-block-header { flex-wrap: wrap; }
    }

    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        scroll-behavior: auto !important;
        transition-duration: 0.01ms !important;
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
      }
      /* A mark that stands still looks hung, so a wait fades where it would turn. */
      :is(
        .typing-mark,
        .activity-group[data-status='working'] .activity-group__icon,
        .progress-event.tool-call--pending .tool-call__icon
      ):not(.is-waiting *) {
        animation: wait-fade calc(2 * var(--duration-spin)) var(--curve-standard) infinite !important;
      }
    }
    @keyframes wait-fade { 50% { opacity: 0.35; } }

    @media (forced-colors: active) {
      #stopBtn::before { forced-color-adjust: none; background: ButtonText; }
      .context-usage.visible[role='meter'] { font-size: var(--type-caption-size) !important; }
      .context-usage.visible::before { display: none; }
      .header,
      .composer-card,
      .plus-menu,
      .model-popover,
      .activity-group,
      .session-identity {
        border-color: CanvasText;
      }
      #sendBtn {
        forced-color-adjust: none;
        color: HighlightText;
        background: Highlight;
      }
      .session-identity[data-boundary] {
        forced-color-adjust: none;
        color: CanvasText;
        background: Canvas;
        border-color: CanvasText;
      }
      button:focus-visible,
      textarea:focus-visible {
        outline: 2px solid Highlight;
        outline-offset: 2px;
      }
      .composer-card:has(#userInput:focus-visible:not([data-pointer-focus])) {
        outline-color: Highlight;
      }
    }

    /* ── Composer drag-drop overlay + attachment strip (2026-05-21 P0 #3) ── */
    .composer-card.dragover {
      border-color: var(--field-edge-active);
      background: var(--bg-control-hover);
    }

    .attachment-strip {
      display: none;
      flex-wrap: wrap;
      gap: 6px;
      padding: 8px 8px 0;
    }
    .attachment-strip.visible { display: flex; }

    .attachment-chip {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 220px;
      height: 26px;
      padding: 0 2px 0 7px;
      border-radius: var(--corner-control);
      background: var(--composer-fill, var(--bg-overlay));
      border: 1px solid var(--control-border);
      color: var(--text-primary);
      font-size: var(--type-label-size);
      line-height: var(--type-label-height);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .attachment-chip.uploading { opacity: 0.65; }
    .attachment-chip.queued { opacity: 0.72; }
    .attachment-chip.failed {
      color: var(--error);
    }
    .attachment-chip .codicon {
      font-size: 14px;
      flex-shrink: 0;
    }
    .attachment-chip__name {
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
      flex: 1 1 auto;
    }
    .context-limit-notice {
      display: block;
      padding: 6px 12px 0;
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      line-height: var(--type-caption-height);
    }
    .context-limit-notice[hidden] { display: none; }
    .attachment-chip__thumb {
      width: 16px;
      height: 16px;
      object-fit: cover;
      border-radius: 3px;
      flex-shrink: 0;
    }
    .attachment-chip__size {
      color: var(--text-secondary);
      font-size: var(--type-caption-size);
      white-space: nowrap;
    }
    .attachment-chip__remove {
      background: none;
      border: 0;
      color: var(--text-secondary);
      cursor: pointer;
      padding: 0;
      width: 22px;
      height: 22px;
      border-radius: var(--corner-control);
      font-size: 0;
      line-height: 1;
      flex-shrink: 0;
    }
    .attachment-chip__remove::before { content: '\\ea76'; font-family: codicon; font-size: 14px; }
    .attachment-chip__remove:hover { color: var(--text-primary); background: var(--composer-fill-strong, var(--hover)); }
    .attachment-chip__remove:focus-visible { outline-offset: -2px; }

    .browse-context-strip {
      display: flex;
      padding: 8px 8px 0;
    }
    .browse-context-strip[hidden] { display: none; }
    .browse-context-strip .attachment-chip { max-width: 100%; }
    .browse-context-strip.is-paused .attachment-chip__name { color: var(--text-secondary); }
  </style>
</head>
<body>

  <!-- ── Header ── -->
  <div class="header" role="banner">
    <div class="header-left">
      <span class="brand-mark" aria-hidden="true"><img src="${markUri}" alt="" width="18" height="18" /></span>
      <span class="header-title" id="headerTitle">Chat</span>
    </div>
    <div class="header-actions">
      <button class="icon-btn" id="sessionsBtn" title="Chats" aria-label="Chats">
        <span class="codicon codicon-history" aria-hidden="true"></span>
      </button>
      <button class="icon-btn" id="newChatBtn" title="New chat" aria-label="New chat">
        <span class="codicon codicon-add" aria-hidden="true"></span>
      </button>
      <span class="header-menu-anchor">
        <button
          class="icon-btn"
          id="actionsBtn"
          title="More"
          aria-label="More actions"
          aria-haspopup="menu"
          aria-expanded="false"
        >
          <span class="codicon codicon-ellipsis" aria-hidden="true"></span>
        </button>
        <div class="actions-menu" id="actionsMenu" role="menu" aria-label="${PRODUCT_NAMES.code} surfaces">
          <button type="button" class="actions-menu-item" role="menuitemcheckbox" id="toggleFocusView" aria-checked="false">
            <span class="codicon codicon-list-selection" aria-hidden="true"></span>
            <span>Focus view</span>
            <span class="codicon codicon-check focus-view-check" aria-hidden="true"></span>
          </button>
          <button type="button" class="actions-menu-item" role="menuitem" id="openReplyBookmarks">
            <span class="codicon codicon-bookmark" aria-hidden="true"></span>
            <span>Reply bookmarks</span>
          </button>
          <button type="button" class="actions-menu-item" role="menuitem" id="openAnsweredQuestions">
            <span class="codicon codicon-question" aria-hidden="true"></span>
            <span>Answered questions</span>
          </button>
          <button type="button" class="actions-menu-item" role="menuitem" id="openBackgroundCommands">
            <span class="codicon codicon-terminal" aria-hidden="true"></span>
            <span>Background commands</span>
          </button>
          <div class="actions-menu-separator" role="separator"></div>
          ${surfaceMenuRows(WORK_SURFACE_IDS)}
          <button type="button" class="actions-menu-item" role="menuitem" id="customizeToggle" aria-expanded="false" aria-controls="customizeItems">
            <span class="codicon codicon-settings" aria-hidden="true"></span>
            <span>${escapeHtml(t('webview.menu.customize'))}</span>
            <span class="codicon codicon-chevron-down actions-menu-item__fold" aria-hidden="true"></span>
          </button>
          <div class="actions-menu-group" id="customizeItems" role="group" aria-labelledby="customizeToggle" hidden>
            <button type="button" class="actions-menu-item" role="menuitem" id="openOutputStyles">
              <span class="codicon codicon-symbol-text" aria-hidden="true"></span>
              <span>Output style</span>
            </button>
            <button type="button" class="actions-menu-item" role="menuitem" id="openNextEffort">
              <span class="codicon codicon-dashboard" aria-hidden="true"></span>
              <span>Next message effort</span>
            </button>
            ${surfaceMenuRows(CUSTOMIZE_SURFACE_IDS)}
          </div>
          <div class="actions-menu-separator" role="separator"></div>
          ${surfaceMenuRows(PRODUCT_SURFACE_IDS)}
          <div class="actions-menu-separator" role="separator"></div>
          <div class="actions-menu-account">
            <span class="actions-menu-account-name" id="menuAccountName">Not signed in</span>
            <span class="actions-menu-account-plan" id="menuAccountPlan">AGI Cloud account</span>
          </div>
          <button type="button" class="actions-menu-item" role="menuitem" id="menuAccountAction">
            <span class="codicon codicon-sign-in" aria-hidden="true"></span>
            <span id="menuAccountActionLabel">Sign in</span>
          </button>
          <button type="button" class="actions-menu-item" role="menuitem" data-surface="account">
            <span class="codicon codicon-account" aria-hidden="true"></span>
            <span>Account &amp; usage</span>
          </button>
        </div>
      </span>
      <button type="button" class="header-account" id="headerAccount" aria-label="Account" title="Account" hidden>
        <span class="header-account__avatar" id="headerAccountAvatar" aria-hidden="true"></span>
        <span class="header-account__label" id="headerAccountLabel"></span>
      </button>
    </div>
  </div>

  <section class="sessions-sheet" id="sessionsSheet" hidden aria-label="Chats">
    <div class="sessions-sheet-head">
      <h2 class="sessions-sheet-title">Chats</h2>
      <div class="sessions-sheet-actions">
        <button type="button" class="icon-btn" id="selectSessions" title="Select chats" aria-label="Select chats" aria-pressed="false">
          <span class="codicon codicon-checklist" aria-hidden="true"></span>
        </button>
        <button
          class="icon-btn"
          id="sessionsArchived"
          type="button"
          title="${escapeHtml(t('webview.archivedSessions'))}"
          aria-label="${escapeHtml(t('webview.archivedSessions'))}"
        >
          <span class="codicon codicon-archive" aria-hidden="true"></span>
        </button>
        <button
          class="icon-btn"
          id="sessionsContinueInCloud"
          type="button"
          title="Continue in the cloud"
          aria-label="Continue in the cloud"
          hidden
        >
          <span class="codicon codicon-cloud-upload" aria-hidden="true"></span>
        </button>
        <button class="icon-btn" id="sessionsSheetClose" title="Close" aria-label="Close chats">
          <span class="codicon codicon-close" aria-hidden="true"></span>
        </button>
      </div>
    </div>
    <div class="sessions-sheet-toggle" role="tablist" aria-label="Where the chats run">
      <button type="button" role="tab" id="sessionsTabLocal" aria-selected="true">Local</button>
      <button type="button" role="tab" id="sessionsTabCloud" aria-selected="false">Cloud</button>
    </div>
    <input
      class="sessions-sheet-search"
      id="sessionsSearch"
      type="search"
      placeholder="Search chats"
      aria-label="Search chats"
      hidden
    />
    <div class="sessions-filters" id="sessionsUnreadFilter">
      <label class="sessions-unread-filter">
        <input id="sessionsUnreadOnly" type="checkbox" />
        Unread only
      </label>
      <div class="sessions-group-controls">
        <select class="sessions-group-filter" id="sessionsGroupFilter" aria-label="Chat group" hidden></select>
        <button type="button" class="icon-btn" id="manageSessionGroups" title="Manage chat groups" aria-label="Manage chat groups" hidden>
          <span class="codicon codicon-settings-gear" aria-hidden="true"></span>
        </button>
      </div>
    </div>
    <div class="sessions-bulk-actions" id="sessionsBulkActions" hidden>
      <span id="sessionsSelectionCount" role="status"></span>
      <button type="button" id="moveSelectedSessions" disabled>Move to group</button>
    </div>
    <div class="sessions-sheet-list" id="sessionsSheetList" role="list"></div>
  </section>

  <div class="runtime-status" id="runtimeStatus" role="status" aria-live="polite">
    <strong id="runtimeStatusTitle" tabindex="-1">Developer runtime needs setup</strong>
    <span id="runtimeStatusMessage">Checking the workspace developer runtime…</span>
    <div class="runtime-status-actions">
      <button type="button" id="runtimeSettingsBtn">Open setup</button>
      <button type="button" class="runtime-status-secondary" id="runtimeRetryBtn">Try again</button>
      <button type="button" class="runtime-status-secondary" id="runtimeHelpBtn">Get help</button>
    </div>
  </div>

  <!-- ── Usage meter banner ── -->
  <div class="usage-meter-banner" id="usageMeterBanner">
    <span class="codicon codicon-cloud" id="meterCloudIcon" aria-hidden="true"></span>
    <div class="usage-meter-bar-wrap" id="meterBarWrap">
      <div
        class="usage-progress"
        id="meterProgress"
        role="progressbar"
        aria-label="AGI Managed Cloud plan usage"
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow="0"
      >
        <div class="usage-progress-fill" id="meterFill"></div>
      </div>
    </div>
    <div class="usage-line">
      <span id="meterText"></span>
      <span class="usage-reset" id="meterReset"></span>
    </div>
    <button class="upgrade-btn" id="upgradeBtn">Upgrade</button>
    <button class="meter-dismiss-btn" id="meterDismissBtn" title="Collapse meter" aria-label="Collapse usage meter">&#215;</button>
  </div>
  <!-- ── Per-limit usage breakdown ── -->
  <ul class="usage-bucket-list" id="meterBuckets" aria-label="Managed Cloud usage limits"></ul>
  <!-- ── Usage meter collapsed pill ── -->
  <div class="usage-meter-collapsed" id="usageMeterCollapsed">
    <button class="meter-restore-btn" id="meterRestoreBtn" title="Show usage details"><span class="codicon codicon-chevron-down" aria-hidden="true"></span> <span id="meterCollapsedLabel">Usage</span></button>
  </div>

  <!-- ── Messages ── -->
  <div class="transcript" role="main" aria-labelledby="transcriptHeading">
    <h1 class="visually-hidden" id="transcriptHeading">Conversation</h1>
    <button class="transcript-prompt" id="transcriptPrompt" type="button" aria-label="Jump to prompt" hidden>
      <span class="transcript-prompt__text" id="transcriptPromptText"></span>
    </button>
    <div id="messages" role="log" aria-live="polite" aria-relevant="additions" tabindex="0" aria-labelledby="transcriptHeading">
      <div class="empty-state" id="emptyState">
        ${emptyStateContent}
      </div>
    </div>
  </div>

  <!-- ── Input ── -->
  <div class="input-area" role="region" aria-label="${escapeHtml(t('webview.landmark.composer'))}">
    <details class="subagents" id="subagentsPanel" aria-label="Subagents" hidden>
      <summary id="subagentsSummary"></summary>
      <ul class="subagents__list" id="subagentsList" tabindex="0" aria-label="Subagent status"></ul>
    </details>
    <section class="side-question" id="sideQuestion" aria-label="Side question" hidden>
      <div class="side-question__header">
        <span class="codicon codicon-comment-discussion" aria-hidden="true"></span>
        <h3 class="side-question__title">Side question</h3>
        <span class="side-question__note">Not added to this chat</span>
        <button type="button" class="message-action" id="sideQuestionClose" title="Close the side question" aria-label="Close the side question">
          <span class="codicon codicon-close" aria-hidden="true"></span>
        </button>
      </div>
      <p class="side-question__question" id="sideQuestionText"></p>
      <div class="side-question__answer" id="sideQuestionAnswer" aria-live="polite"></div>
    </section>
    <!-- Hidden model select (keeps JS working; pill shows selected label) -->
    <select class="model-row" id="modelSelect" aria-label="Model">
      ${modelOptionsHtml}
    </select>

    <!-- Plus-menu popover -->
    <div class="plus-menu" id="plusMenu" role="menu" aria-label="Attach or add context">
      <div class="plus-menu-label" id="plusMenuLabel">Add context</div>
      <button type="button" class="plus-menu-item" id="plusMenuUpload" role="menuitem">
        <span class="pm-icon codicon codicon-file-add" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Attach workspace files</span>
          <span class="plus-menu-description">Include text files in your next message</span>
        </span>
      </button>
      <button type="button" class="plus-menu-item" id="plusMenuPicture" role="menuitem">
        <span class="pm-icon codicon codicon-file-media" aria-hidden="true"></span>
        <span class="plus-menu-copy"><span class="plus-menu-title" dir="auto">${escapeHtml(t('webview.menu.picture'))}</span></span>
      </button>
      <input type="file" id="pictureInput" aria-label="${escapeHtml(t('webview.menu.picture'))}" accept="image/png,image/jpeg,image/gif,image/webp" multiple hidden />
      <button type="button" class="plus-menu-item" data-context-kind="selection" role="menuitem">
        <span class="pm-icon codicon codicon-selection" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Selection</span>
          <span class="plus-menu-description"></span>
        </span>
      </button>
      <button type="button" class="plus-menu-item" data-context-kind="open-files" role="menuitem">
        <span class="pm-icon codicon codicon-files" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Open editors</span>
          <span class="plus-menu-description"></span>
        </span>
      </button>
      <button type="button" class="plus-menu-item" data-context-kind="problems" role="menuitem">
        <span class="pm-icon codicon codicon-warning" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Problems</span>
          <span class="plus-menu-description"></span>
        </span>
      </button>
      <button type="button" class="plus-menu-item" data-context-kind="git-diff" role="menuitem">
        <span class="pm-icon codicon codicon-git-compare" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Git changes</span>
          <span class="plus-menu-description"></span>
        </span>
      </button>
      <button type="button" class="plus-menu-item" data-context-kind="terminal" role="menuitem">
        <span class="pm-icon codicon codicon-terminal" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Terminal output</span>
          <span class="plus-menu-description"></span>
        </span>
      </button>
      <button type="button" class="plus-menu-item" data-context-kind="url" role="menuitem">
        <span class="pm-icon codicon codicon-link" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Web page</span>
          <span class="plus-menu-description"></span>
        </span>
      </button>
      <div class="plus-menu-divider" role="separator"></div>
      <button type="button" class="plus-menu-item" id="slashBtn" role="menuitem" aria-haspopup="menu" aria-controls="slashMenu">
        <span class="pm-icon codicon codicon-run-all" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Commands</span>
          <span class="plus-menu-description">${escapeHtml(t('webview.composer.commandsHint'))}</span>
        </span>
      </button>
      <button
        type="button"
        class="plus-menu-item"
        id="plusMenuBrowse"
        role="menuitemcheckbox"
        aria-checked="false"
      >
        <span class="pm-icon codicon codicon-globe" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Browse the web</span>
          <span class="plus-menu-description">Search the web (off in Local mode)</span>
        </span>
      </button>
      <button
        type="button"
        class="plus-menu-item"
        id="plusMenuSearchSetup"
        role="menuitem"
        hidden
        disabled
      >
        <span class="pm-icon codicon codicon-key" aria-hidden="true"></span>
        <span class="plus-menu-copy">
          <span class="plus-menu-title">Set up web search</span>
          <span class="plus-menu-description">Configure a search key for Local or Your key</span>
        </span>
      </button>
    </div>

    <!-- Model picker popover -->
    <div class="model-popover" id="modelPopover" role="dialog" aria-label="Models"></div>
    <div class="model-popover" id="controlsPopover" role="menu" aria-label="Mode"></div>

    <!-- Composer card -->
    <section class="account-notice" id="accountNotice" role="alert" aria-labelledby="accountNoticeTitle" hidden>
      <strong id="accountNoticeTitle" tabindex="-1"></strong>
      <span id="accountNoticeMessage"></span>
      <div class="account-notice-actions">
        <button type="button" id="accountNoticePrimary">${escapeHtml(t('webview.accountNotice.getHelp'))}</button>
        <button type="button" class="account-notice-secondary" id="accountNoticeSecondary">${escapeHtml(t('webview.accountNotice.signOut'))}</button>
      </div>
    </section>
    <div class="visually-hidden" id="approvalAnnouncer" role="status" aria-live="assertive"></div>
    <div class="approval-dock" id="approvalDock"></div>
    <div class="composer-card" id="composerCard">
      <div
        class="browse-context-strip"
        id="projectContextStrip"
        role="list"
        aria-label="Active project"
        hidden
      >
        <span class="attachment-chip" role="listitem">
          <span class="codicon codicon-folder" aria-hidden="true"></span>
          <span class="attachment-chip__name" id="projectContextName"></span>
          <span class="attachment-chip__size" id="projectContextPaused" hidden></span>
          <span class="visually-hidden" id="projectContextPausedReason"></span>
          <button
            type="button"
            class="attachment-chip__remove"
            id="projectContextRemove"
            aria-label="Stop using this project"
          >&#215;</button>
        </span>
      </div>
      <div
        class="browse-context-strip"
        id="browseContextStrip"
        role="list"
        aria-label="Web browsing context"
        hidden
      >
        <span class="attachment-chip" role="listitem">
          <span class="codicon codicon-globe" aria-hidden="true"></span>
          <span class="attachment-chip__name">Browse the web for current sources</span>
          <button
            type="button"
            class="attachment-chip__remove"
            id="browseContextRemove"
            aria-label="Remove web browsing"
          >&#215;</button>
        </span>
      </div>
      <!-- Editor context chips, pushed by the host from the active editor -->
      <div class="attachment-strip" id="editorContextStrip" role="list" aria-label="Editor context attached to the next message"></div>
      <!-- Attachment chips strip, populated by drag-drop / paste / +menu -->
      <div class="attachment-strip" id="attachmentStrip" role="list" aria-label="Pending attachments"></div>
      <div class="browse-context-strip" id="nextEffortNotice" hidden>
        <span class="attachment-chip">
          <span id="nextEffortLabel" role="status"></span>
          <button type="button" class="attachment-chip__remove" id="clearNextEffort" aria-label="Clear next message effort">&#215;</button>
        </span>
      </div>
      <div class="context-limit-notice" id="contextLimitNotice" role="status" aria-live="polite" hidden></div>
      <div class="input-row">
        <div class="input-wrapper">
          <textarea
            id="userInput"
            placeholder="${escapeHtml(t('webview.composer.placeholder'))}"
            rows="1"
            spellcheck="true"
            dir="auto"
            aria-label="${escapeHtml(t('webview.composer.placeholder'))}"
            aria-autocomplete="list"
            aria-controls="mentionDropdown"
          ></textarea>
        </div>
      </div>
      <div class="composer-bottom">
        <button class="plus-btn" id="plusBtn" title="Attach or use tools" aria-label="Attach or use tools" aria-haspopup="menu" aria-expanded="false"><span class="codicon codicon-add" aria-hidden="true"></span></button>
        <button class="controls-summary" id="controlsSummary" title="Mode" aria-label="Mode"><span class="codicon codicon-${modeIcon} controls-summary__icon" aria-hidden="true"></span><span class="controls-summary__label">${modeLabel}</span></button>
        <button class="model-pill" id="modelPill" title="Model" aria-haspopup="dialog" aria-expanded="false">Auto</button>
        <button class="icon-btn" id="dictationBtn" type="button" title="Dictate with AGI Cloud" aria-label="Dictate with AGI Cloud" aria-pressed="false" hidden>
          <span class="codicon codicon-mic" aria-hidden="true"></span>
        </button>
        <button id="sendBtn" title="Send (Enter)" aria-label="Send"><span class="send-action-label" id="sendActionLabel"></span></button>
        <button id="stopBtn" title="Stop response" aria-label="Stop response"></button>
      </div>
      <div class="mention-dropdown" id="mentionDropdown" role="listbox" aria-label="Workspace files and symbols"></div>
      <div class="slash-menu" id="slashMenu" role="menu" aria-label="Commands">
        <div class="slash-menu-list" id="slashList"></div>
      </div>
    </div>
    <div class="composer-status">
      <span
        class="session-identity"
        id="sessionIdentity"
        role="status"
        aria-live="polite"
      >
        <span class="session-identity-icon codicon" aria-hidden="true"></span>
        <span class="session-identity-copy">
          <span id="sessionBoundaryLabel"></span><span id="sessionIdentitySeparator" hidden>, </span><span id="sessionProviderLabel"></span>
        </span>
      </span>
      <span class="follow-up-status" id="followUpStatus" role="status" aria-live="polite"></span>
      <button type="button" class="context-shorten" id="shortenChat" aria-label="${escapeHtml(t('webview.composer.shortenChat'))}" hidden><span class="context-usage" id="contextUsage"></span></button>
      <button type="button" class="composer-status-signin" id="composerStatusSignIn" hidden>Sign in</button>
    </div>
    <div class="dictation-recovery">
      <span class="follow-up-status" id="dictationStatus" role="status" aria-live="polite"></span>
      <button type="button" class="composer-status-signin" id="dictationSignIn" hidden>Sign in</button>
    </div>
  </div>

  <!-- Markdown rendering bundle (markdown-it + DOMPurify). Loaded before the
       inline script so window.agiRender is available when needed. -->
  <script nonce="${nonce}" src="${renderJsUri}"></script>

  <script nonce="${nonce}">
    var L10N = ${webviewStringsScript()};

    function fillText(template, values) {
      return template.replace(/\\{([a-zA-Z]+)\\}/g, function (match, name) {
        return Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match;
      });
    }

    function pluralText(entry, count, values) {
      var category = new Intl.PluralRules(entry.locale).select(count);
      var template = entry.forms[category] || entry.forms.other || '';
      return fillText(
        template,
        Object.assign({ count: new Intl.NumberFormat(entry.locale).format(count) }, values || {})
      );
    }

    const vscodeHost = acquireVsCodeApi();
    // Cmd+Esc and Ctrl+Esc belong to VS Code keybindings (Open Chat); a modified
    // Escape must not also dismiss a menu, the Getting started card, or stop a turn.
    function isPlainEscape(event) {
      return event.key === 'Escape' && !event.metaKey && !event.ctrlKey && !event.altKey;
    }
    const sessionBinding = { origin: '${bindingOrigin}', epoch: ${bindingEpoch} };
    const composerBinding = { instance: '${nonce}', revision: 0 };
    // The host moved the box to another chat; a draft it sends for the box before that still fits.
    let composerMove = { from: -1, to: -1 };
    function composerSnapshot() {
      return {
        instance: composerBinding.instance,
        revision: composerBinding.revision,
        attachments: attachmentStrip ? attachmentStrip.children.length : 0
      };
    }
    const vscode = {
      postMessage: function(message) {
        return vscodeHost.postMessage(Object.assign({}, message, {
          origin: sessionBinding.origin,
          epoch: sessionBinding.epoch
        }));
      },
      getState: function() { return vscodeHost.getState(); },
      setState: function(state) { return vscodeHost.setState(state); }
    };

    // A theme whose quiet ink equals its main one leaves nothing quiet, so one is mixed from it.
    function readInks() {
      var style = getComputedStyle(document.documentElement);
      var main = style.getPropertyValue('--vscode-foreground').trim().toLowerCase();
      var quiet = style.getPropertyValue('--vscode-descriptionForeground').trim().toLowerCase();
      document.documentElement.toggleAttribute('data-one-ink', main !== '' && main === quiet);
    }
    readInks();
    new MutationObserver(readInks).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['style']
    });

    // ── DOM refs ──────────────────────────────────────────────────────────────
    const messagesEl = document.getElementById('messages');
    const transcriptPrompt = document.getElementById('transcriptPrompt');
    const transcriptPromptText = document.getElementById('transcriptPromptText');
    let pinnedPrompt = null;
    let followingTranscript = true;
    let focusView = false;

    function updatePinnedPrompt() {
      const top = messagesEl.getBoundingClientRect().top;
      const prompts = messagesEl.querySelectorAll('.message.user[data-text]');
      let start = 0;
      let end = prompts.length;
      while (start < end) {
        const middle = Math.floor((start + end) / 2);
        if (prompts[middle].getBoundingClientRect().bottom <= top) start = middle + 1;
        else end = middle;
      }
      const previousPrompt = prompts[start - 1] || null;
      if (previousPrompt === pinnedPrompt) return;
      pinnedPrompt = previousPrompt;
      transcriptPrompt.hidden = !pinnedPrompt;
      const text = pinnedPrompt ? pinnedPrompt.getAttribute('data-text') : '';
      const line = text.replace(/\\s+/g, ' ').trim();
      const preview = line.length > 120 ? line.slice(0, 119) + '…' : line;
      transcriptPromptText.textContent = preview;
      transcriptPrompt.setAttribute('aria-label', 'Jump to prompt: ' + preview);
      return true;
    }

    function followTranscriptEnd(force) {
      if (force) followingTranscript = true;
      if (followingTranscript) messagesEl.scrollTop = messagesEl.scrollHeight;
      if (updatePinnedPrompt() && followingTranscript) messagesEl.scrollTop = messagesEl.scrollHeight;
    }

    messagesEl.addEventListener('scroll', function () {
      const distance = messagesEl.scrollHeight - messagesEl.clientHeight - messagesEl.scrollTop;
      followingTranscript = distance <= 24;
      updatePinnedPrompt();
    }, { passive: true });

    transcriptPrompt.addEventListener('click', function () {
      if (!pinnedPrompt) return;
      const prompt = pinnedPrompt;
      followingTranscript = false;
      messagesEl.focus({ preventScroll: true });
      prompt.scrollIntoView({ block: 'start' });
      updatePinnedPrompt();
    });
    const subagentsPanel = document.getElementById('subagentsPanel');
    const subagentsSummary = document.getElementById('subagentsSummary');
    const subagentsList = document.getElementById('subagentsList');
    var SUBAGENT_STATE_LABELS = ${serializeForInlineScript(DEVELOPER_CHILD_TASK_STATE_LABELS)};
    function renderSubagents(tasks) {
      if (!subagentsPanel || !subagentsSummary || !subagentsList) return;
      var list = Array.isArray(tasks) ? tasks : [];
      const wasHidden = subagentsPanel.hidden;
      const focusedTask = subagentsList.contains(document.activeElement)
        ? document.activeElement.getAttribute('data-stop-task')
        : null;
      let restoredFocus = null;
      subagentsList.replaceChildren();
      subagentsPanel.hidden = list.length === 0;
      if (list.length === 0) {
        subagentsPanel.open = false;
        return;
      }
      var counts = Object.keys(SUBAGENT_STATE_LABELS)
        .map(function (state) {
          var count = list.filter(function (task) { return task.state === state; }).length;
          return count > 0 ? count + ' ' + SUBAGENT_STATE_LABELS[state].toLowerCase() : '';
        })
        .filter(Boolean);
      subagentsSummary.textContent = 'Subagents (' + list.length + '), ' + counts.join(', ');
      var active = false;
      for (var i = 0; i < list.length; i++) {
        const task = list[i];
        if (task.state === 'running' || task.state === 'queued' || task.state === 'awaiting_input') {
          active = true;
        }
        var row = document.createElement('li');
        row.className = 'subagents__row';
        row.dataset.state = task.state;
        var title = document.createElement('span');
        title.className = 'subagents__title';
        title.textContent = task.title;
        var state = document.createElement('span');
        state.className = 'subagents__state';
        state.textContent = task.stopping ? 'Stopping…' : SUBAGENT_STATE_LABELS[task.state] || '';
        if (task.state === 'completed' || task.state === 'failed' || task.state === 'cancelled') {
          const elapsed = Date.parse(task.updatedAt) - Date.parse(task.createdAt);
          if (Number.isFinite(elapsed) && elapsed > 0) {
            state.textContent += ', ' + formatElapsedMs(elapsed);
          }
        }
        row.append(title, state);
        if (task.canStop && task.state === 'running' && !task.stopping) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'approval-card__action subagents__action';
          button.textContent = 'Stop';
          button.setAttribute('aria-label', 'Stop subagent ' + task.title);
          button.setAttribute('data-stop-task', task.id);
          button.addEventListener('click', function() {
            vscode.postMessage({ type: 'stopChildTask', payload: { taskId: task.id } });
          });
          if (focusedTask === task.id) restoredFocus = button;
          row.appendChild(button);
        }
        if (task.transcriptAvailable) {
          const transcriptButton = document.createElement('button');
          transcriptButton.type = 'button';
          transcriptButton.className = 'approval-card__action subagents__action';
          transcriptButton.textContent = 'Transcript';
          transcriptButton.setAttribute('aria-label', 'View transcript for ' + task.title);
          transcriptButton.addEventListener('click', function() {
            vscode.postMessage({ type: 'openChildTaskTranscript', payload: { taskId: task.id } });
          });
          row.appendChild(transcriptButton);
        }
        subagentsList.appendChild(row);
      }
      if (wasHidden && active) subagentsPanel.open = true;
      if (focusedTask && subagentsPanel.open) {
        focusUnasked(restoredFocus || subagentsSummary);
      }
    }
    const contextLimitNotice = document.getElementById('contextLimitNotice');
    const userInput = document.getElementById('userInput');
    userInput?.addEventListener('pointerdown', () => userInput.setAttribute('data-pointer-focus', ''));
    let tabbing = false;
    document.addEventListener('keydown', (event) => { tabbing = event.key === 'Tab'; }, true);
    document.addEventListener('keyup', () => { tabbing = false; }, true);
    userInput?.addEventListener('focus', () => {
      if (!tabbing) userInput.setAttribute('data-pointer-focus', '');
    });
    userInput?.addEventListener('blur', () => {
      userInput.removeAttribute('data-pointer-focus');
      if (mentionQuery !== null) hideMentionDropdown();
    });
    const sendBtn = document.getElementById('sendBtn');
    const stopBtn = document.getElementById('stopBtn');
    const sendActionLabel = document.getElementById('sendActionLabel');
    const followUpStatus = document.getElementById('followUpStatus');
    const modelSelect = document.getElementById('modelSelect');
    const modelPill = document.getElementById('modelPill');
    const modelPopoverEl = document.getElementById('modelPopover');
    const controlsPopoverEl = document.getElementById('controlsPopover');
    const plusBtn = document.getElementById('plusBtn');
    const plusMenu = document.getElementById('plusMenu');
    const plusMenuBrowse = document.getElementById('plusMenuBrowse');
    const browseContextStrip = document.getElementById('browseContextStrip');
    const projectContextStrip = document.getElementById('projectContextStrip');
    const projectContextName = document.getElementById('projectContextName');
    const projectContextPaused = document.getElementById('projectContextPaused');
    const projectContextPausedReason = document.getElementById('projectContextPausedReason');
    const projectContextRemove = document.getElementById('projectContextRemove');
    const browseContextRemove = document.getElementById('browseContextRemove');
    const actionsBtn = document.getElementById('actionsBtn');
    const actionsMenu = document.getElementById('actionsMenu');
    const headerAccount = document.getElementById('headerAccount');
    const headerAccountAvatar = document.getElementById('headerAccountAvatar');
    const headerAccountLabel = document.getElementById('headerAccountLabel');
    const menuAccountName = document.getElementById('menuAccountName');
    const menuAccountPlan = document.getElementById('menuAccountPlan');
    const menuAccountAction = document.getElementById('menuAccountAction');
    const menuAccountActionLabel = document.getElementById('menuAccountActionLabel');
    const newChatBtn = document.getElementById('newChatBtn');
    const sessionsBtn = document.getElementById('sessionsBtn');
    const sessionsSheet = document.getElementById('sessionsSheet');
    const sessionsSheetClose = document.getElementById('sessionsSheetClose');
    const sessionsSheetList = document.getElementById('sessionsSheetList');
    const sessionsSearch = document.getElementById('sessionsSearch');
    const sessionsTabLocal = document.getElementById('sessionsTabLocal');
    const sessionsTabCloud = document.getElementById('sessionsTabCloud');
    const sessionsContinueInCloud = document.getElementById('sessionsContinueInCloud');
    const sessionsArchived = document.getElementById('sessionsArchived');
    const sessionsUnreadFilter = document.getElementById('sessionsUnreadFilter');
    const sessionsUnreadOnly = document.getElementById('sessionsUnreadOnly');
    const sessionsGroupFilter = document.getElementById('sessionsGroupFilter');
    const manageSessionGroups = document.getElementById('manageSessionGroups');
    const selectSessions = document.getElementById('selectSessions');
    const sessionsBulkActions = document.getElementById('sessionsBulkActions');
    const sessionsSelectionCount = document.getElementById('sessionsSelectionCount');
    const moveSelectedSessions = document.getElementById('moveSelectedSessions');
    const slashBtn = document.getElementById('slashBtn');
    const slashMenu = document.getElementById('slashMenu');
    const slashList = document.getElementById('slashList');
    const composerStatusSignIn = document.getElementById('composerStatusSignIn');
    const mentionDropdown = document.getElementById('mentionDropdown');
    const sessionIdentity = document.getElementById('sessionIdentity');
    const sessionBoundaryLabel = document.getElementById('sessionBoundaryLabel');
    const sessionIdentitySeparator = document.getElementById('sessionIdentitySeparator');
    const sessionProviderLabel = document.getElementById('sessionProviderLabel');
    const controlsSummary = document.getElementById('controlsSummary');
    const contextUsageEl = document.getElementById('contextUsage');
    const runtimeStatusEl = document.getElementById('runtimeStatus');
    const runtimeStatusTitleEl = document.getElementById('runtimeStatusTitle');
    const runtimeStatusMessageEl = document.getElementById('runtimeStatusMessage');
    const runtimeSettingsBtn = document.getElementById('runtimeSettingsBtn');
    const runtimeRetryBtn = document.getElementById('runtimeRetryBtn');
    const runtimeHelpBtn = document.getElementById('runtimeHelpBtn');
    const accountNoticeEl = document.getElementById('accountNotice');
    const accountNoticeTitleEl = document.getElementById('accountNoticeTitle');
    const accountNoticeMessageEl = document.getElementById('accountNoticeMessage');
    const accountNoticePrimaryBtn = document.getElementById('accountNoticePrimary');
    const accountNoticeSecondaryBtn = document.getElementById('accountNoticeSecondary');
    // The Getting started card and the three ways in live in the empty state,
    // which New chat re-mounts from a template. So they are looked up when used,
    // their state is kept here and repainted on mount, and their clicks are
    // handled by one delegated listener.
    var onboardingVisible = Boolean(document.getElementById('onboarding') && !document.getElementById('onboarding').hidden);
    var checklistDone = {};
    var lastWorkspaceStatus = null;
    var focusCardOnMount = false;
    // VSCODE-SIGNIN-SIDEBAR-NO-PROGRESS-01: { userCode, verificationUrl } while a
    // device sign-in waits for approval, else null.
    var signInPending = null;

    // ── Usage meter DOM refs ──────────────────────────────────────────────────
    const usageMeterBanner = document.getElementById('usageMeterBanner');
    const usageMeterCollapsed = document.getElementById('usageMeterCollapsed');
    const meterFill = document.getElementById('meterFill');
    const meterText = document.getElementById('meterText');
    const meterReset = document.getElementById('meterReset');
    const upgradeBtn = document.getElementById('upgradeBtn');
    const meterDismissBtn = document.getElementById('meterDismissBtn');
    const meterRestoreBtn = document.getElementById('meterRestoreBtn');
    const meterBarWrap = document.getElementById('meterBarWrap');
    const meterProgress = document.getElementById('meterProgress');
    const meterCollapsedLabel = document.getElementById('meterCollapsedLabel');
    const meterCloudIcon = document.getElementById('meterCloudIcon');
    const meterBuckets = document.getElementById('meterBuckets');

    // Initial collapsed state (injected by extension host)
    var meterCollapsed = ${meterCollapsed ? 'true' : 'false'};
    var activeRuntimeSource = null;
    // Plan usage and the runtime trust boundary have different authorities.
    // The account usage endpoint can describe the signed-in account, but only
    // ThreadSummary.trustMode from the CLI proves whether this developer session is Local,
    // BYOK, or Managed Cloud. Keep the header neutral until that summary arrives.
    var sessionBoundaryAuthoritative = false;
    var activeSessionTrustMode = null;
    // Whether the CLI holds a key for a your-key route: 'checking' until its key
    // list answers, 'unknown' when this CLI cannot say.
    var activeKeyStatus = 'unknown';
    var webSearchDenial = null;
    var webSearchNeedsKey = false;
    var activeAccountIdentity = null;
    var activeAccountStatus = 'loading';
    var activeProviderIdentity = '';
    var activeMode = '${initialMode}';
    var activeEditAutomatically = false;
    var settingsRequireShellApproval = false;
    var activeEffort = '${initialEffort}';
    var activeSupportsEffort = ${supportsEffort ? 'true' : 'false'};
    var runtimeBlock = null;
    // The server refuses this account: the notice replaces the composer, and it
    // is its own flag so a runtime that becomes ready cannot hand the composer back.
    var accountNotice = null;
    function composerBlocked() { return runtimeBlock !== null || accountNotice !== null; }
    var runtimeCliMissing = false;
    var lastUsageMeterPayload = null;
    var cloudGateCopy = null;
    var cloudGateCopyApplied = false;
    function applyCloudGateCopy() {
      var gateHeadline = document.getElementById('emptyStateHeadline');
      var gateCopy = document.getElementById('emptyStateCopy');
      if (!gateHeadline || !gateCopy) return;
      if (cloudGateCopy !== null && runtimeBlock === null) {
        gateHeadline.textContent = cloudGateCopy.headline;
        gateCopy.textContent = cloudGateCopy.copy;
        cloudGateCopyApplied = true;
      } else if (cloudGateCopyApplied) {
        gateHeadline.textContent = 'Start a conversation';
        gateCopy.textContent = 'Ask about your code or describe a change.';
        cloudGateCopyApplied = false;
      }
    }
    // ── Getting started checklist (E43) ──────────────────────────────────────
    function focusAfterOnboarding() {
      if (runtimeBlock === null) {
        if (userInput && !userInput.disabled) focusUnasked(userInput);
      } else if (runtimeSettingsBtn && !runtimeSettingsBtn.hidden && !runtimeSettingsBtn.disabled) {
        focusUnasked(runtimeSettingsBtn);
      } else if (runtimeStatusTitleEl) {
        focusUnasked(runtimeStatusTitleEl);
      }
    }
    function paintChecklistItem(name) {
      var card = document.getElementById('onboarding');
      var item = card ? card.querySelector('[data-check="' + name + '"]') : null;
      if (!item) return;
      var done = checklistDone[name] === true;
      item.dataset.done = String(done);
      var mark = item.querySelector('.getting-started__mark');
      if (mark) mark.setAttribute('aria-label', done ? L10N.gsDone : L10N.gsNotDone);
    }
    function setChecklistItem(name, done) {
      checklistDone[name] = done;
      paintChecklistItem(name);
    }
    // The card is not modal: the composer and the rest of the panel stay usable
    // while it is open. A replay (Show Getting Started) moves focus to it.
    function setOnboardingVisible(visible, focusCard) {
      onboardingVisible = visible;
      var card = document.getElementById('onboarding');
      if (!card) return;
      var hadFocus = card.contains(document.activeElement);
      card.hidden = !visible;
      if (visible && focusCard) {
        var title = document.getElementById('onboardingTitle');
        if (title) title.focus();
      } else if (!visible && hadFocus) {
        focusAfterOnboarding();
      }
    }
    function completeOnboarding() {
      setOnboardingVisible(false);
      vscode.postMessage({ type: 'completeOnboarding' });
    }
    function paintWorkspaceItem() {
      var lede = document.getElementById('onboardingWorkspaceLede');
      var action = document.getElementById('onboardingWorkspaceAction');
      var status = lastWorkspaceStatus;
      if (!lede || !action || status === null) return;
      if (status === 'probing') {
        lede.textContent = L10N.gsProbing;
        action.hidden = true;
      } else if (status === 'workspace-required') {
        lede.textContent = L10N.gsNoFolder;
        action.textContent = L10N.gsOpenFolder;
        action.hidden = false;
      } else if (status === 'workspace-untrusted') {
        lede.textContent = L10N.gsUntrusted;
        action.textContent = L10N.gsManageTrust;
        action.hidden = false;
      } else if (status === 'unavailable') {
        lede.textContent = runtimeCliMissing ? L10N.gsCliMissing : L10N.gsRuntimeDown;
        action.textContent = runtimeCliMissing ? L10N.gsInstallCli : L10N.gsRuntimeSetup;
        action.hidden = false;
      } else {
        lede.textContent = L10N.gsReady;
        action.hidden = true;
      }
    }
    function renderOnboardingWorkspaceState(status) {
      lastWorkspaceStatus = status;
      renderComposerSignIn();
      setChecklistItem('workspace', status === 'ready');
      paintWorkspaceItem();
    }
    function paintSignInPending(needsSignIn) {
      var row = document.getElementById('signInPending');
      if (!row) return;
      var pending = signInPending;
      row.hidden = pending === null || !needsSignIn;
      if (pending === null) return;
      var text = document.getElementById('signInPendingText');
      var copy = document.getElementById('signInPendingCopy');
      var open = document.getElementById('signInPendingOpen');
      if (text) {
        text.textContent = pending.userCode
          ? fillText(L10N.signInPendingCode, { code: pending.userCode })
          : L10N.signInPendingNoCode;
      }
      if (copy) copy.hidden = !pending.userCode;
      if (open) {
        var url = typeof pending.verificationUrl === 'string' ? pending.verificationUrl : '';
        var lower = url.toLowerCase();
        var safe = lower.indexOf('https://') === 0 || lower.indexOf('http://') === 0;
        open.hidden = !safe;
        if (safe) open.setAttribute('href', url);
      }
    }
    // Repaints a freshly mounted empty state from the kept state.
    function paintGettingStarted() {
      var card = document.getElementById('onboarding');
      if (card) card.hidden = !onboardingVisible;
      Object.keys(checklistDone).forEach(paintChecklistItem);
      paintWorkspaceItem();
      if (focusCardOnMount && card && !card.hidden) {
        focusCardOnMount = false;
        var title = document.getElementById('onboardingTitle');
        if (title) title.focus();
      }
    }
    document.addEventListener('click', function(event) {
      var target = event.target;
      if (!(target instanceof Element)) return;
      var control = target.closest(
        '#onboardingSkip, #onboardingModeAction, #onboardingPermissionDocs, #onboardingPrivacySettings, #onboardingGetHelp, #onboardingWorkspaceAction, .empty-state-way'
      );
      if (!control) return;
      if (control.id === 'onboardingSkip') {
        completeOnboarding();
      } else if (control.id === 'onboardingModeAction') {
        // Opened after this click finishes, so the close-on-outside-click
        // handling of the same click cannot close it again.
        setTimeout(function() { if (controlsSummary) controlsSummary.click(); }, 0);
      } else if (control.id === 'onboardingPermissionDocs') {
        vscode.postMessage({ type: 'openPermissionDocs' });
      } else if (control.id === 'onboardingPrivacySettings') {
        vscode.postMessage({ type: 'openPrivacySettings' });
      } else if (control.id === 'onboardingGetHelp') {
        vscode.postMessage({ type: 'openHelp' });
      } else if (control.id === 'onboardingWorkspaceAction') {
        vscode.postMessage({
          type: runtimeBlock === 'workspace-required'
            ? 'openWorkspace'
            : runtimeBlock === 'workspace-untrusted'
              ? 'manageWorkspaceTrust'
              : runtimeCliMissing
                ? 'installCli'
                : 'openSettings'
        });
      } else if (control.dataset.action === 'copy-signin-code') {
        vscode.postMessage({ type: 'openSurface', payload: { surfaceId: 'copySignInCode' } });
      } else if (control.dataset.action === 'cancel-signin') {
        vscode.postMessage({ type: 'cancelSignIn' });
      } else if (control.dataset.action === 'own-key') {
        vscode.postMessage({ type: 'openSurface', payload: { surfaceId: 'providerKeys' } });
      } else if (control.dataset.action === 'local-model') {
        setTimeout(function() { if (modelPill) modelPill.click(); }, 0);
      }
    });
    document.addEventListener('keydown', function(event) {
      if (!isPlainEscape(event)) return;
      var card = document.getElementById('onboarding');
      if (!card || card.hidden || !(event.target instanceof Node) || !card.contains(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
      completeOnboarding();
    });
    if (runtimeHelpBtn) {
      runtimeHelpBtn.addEventListener('click', function() {
        vscode.postMessage({ type: 'openHelp' });
      });
    }

    // ── Usage meter helpers ───────────────────────────────────────────────────
    function applyMeterCollapsed(collapsed) {
      meterCollapsed = collapsed;
      if (meterBuckets && meterBuckets.childElementCount > 0) {
        meterBuckets.style.display = collapsed ? 'none' : 'block';
      }
      if (!usageMeterBanner || !usageMeterCollapsed) return;
      if (collapsed) {
        usageMeterBanner.style.display = 'none';
        usageMeterCollapsed.style.display = 'flex';
      } else {
        usageMeterCollapsed.style.display = 'none';
        // banner display is controlled by renderUsageMeter; show it
        usageMeterBanner.style.display = 'flex';
      }
    }

    // Trust boundary shown in the header pill. Local / BYOK / Managed Cloud are
    // separate boundaries. Account usage may prepare presentation data, but the
    // pill names one only after the CLI reports the authoritative session route.
    // Managed Cloud is the only route that leaves the machine, so it is the only
    // one styled as a warning.
    var SESSION_IDENTITY_BY_SOURCE = {
      'unbounded': { label: 'Local', boundary: 'local', showProvider: false, title: 'Workspace-local runtime - nothing leaves this machine' },
      'user-api-key': { label: 'Your key', boundary: 'byok', showProvider: true, title: 'Your own API key - requests go straight to the provider' },
      'user-api-key-missing': { label: 'Not set up', boundary: 'none', showProvider: false, title: 'No AGI sign-in and no saved provider key, so this chat cannot run yet. Sign in to AGI, add a provider key in Settings, or pick a model on this device' },
      'managed-plan': { label: 'Cloud', boundary: 'cloud', showProvider: false, title: 'AGI Managed Cloud - prompts are sent to AGI infrastructure' },
      'managed-unavailable': { label: 'Cloud unavailable', boundary: 'none', showProvider: false, title: 'The signed-in AGI plan does not currently include Managed Cloud developer access' },
      'runtime-unavailable': { label: 'Runtime unavailable', boundary: 'none', showProvider: false, title: 'Connect the workspace-scoped AGI CLI before selecting a Local, your-key, or Managed Cloud boundary' },
    };

    function renderSessionIdentity() {
      if (!sessionIdentity || !sessionBoundaryLabel || !sessionProviderLabel ||
          !sessionIdentitySeparator || !activeRuntimeSource) return;
      if (runtimeBlock === 'workspace-required') {
        renderNoWorkspaceIdentity();
        return;
      }
      if (runtimeBlock === 'workspace-untrusted') {
        renderBlockedWorkspaceIdentity();
        return;
      }
      var keyUnconfirmed = activeRuntimeSource === 'user-api-key' && activeKeyStatus === 'checking';
      if (!sessionBoundaryAuthoritative || keyUnconfirmed) {
        // Naming a route the CLI has not confirmed would be a claim about where
        // the prompt goes. Say nothing until the session summary arrives, and
        // say "Your key" only once the CLI's key list shows one.
        sessionBoundaryLabel.textContent = '';
        sessionProviderLabel.textContent = '';
        sessionIdentitySeparator.hidden = true;
        sessionIdentity.setAttribute('data-boundary', 'none');
        sessionIdentity.removeAttribute('title');
        sessionIdentity.removeAttribute('aria-label');
        sessionIdentity.style.display = 'none';
        return;
      }
      // An unrecognised source falls back to the cloud label on purpose: never
      // claim "Local" for a boundary this webview cannot identify.
      var specKey = activeRuntimeSource === 'user-api-key' && activeKeyStatus === 'missing'
        ? 'user-api-key-missing'
        : activeRuntimeSource;
      var spec = SESSION_IDENTITY_BY_SOURCE[specKey] || SESSION_IDENTITY_BY_SOURCE['managed-plan'];
      var showProviderIdentity = spec.showProvider;
      sessionBoundaryLabel.textContent = spec.label;
      sessionProviderLabel.textContent = showProviderIdentity ? activeProviderIdentity : '';
      sessionIdentitySeparator.hidden = !showProviderIdentity || !activeProviderIdentity;
      sessionIdentity.setAttribute('data-boundary', spec.boundary);
      var title = spec.title;
      // On a Cloud route the provider is the route's own internal id
      // (managed_cloud), which says nothing the label does not.
      if (activeProviderIdentity && activeRuntimeSource !== 'runtime-unavailable' &&
          spec.boundary !== 'cloud') {
        title += ', Provider: ' + activeProviderIdentity;
      }
      if (activeAccountIdentity &&
          (activeRuntimeSource === 'managed-plan' || activeRuntimeSource === 'managed-unavailable')) {
        title += ', Account: ' + activeAccountIdentity.displayName;
        if (activeAccountIdentity.email) title += ' (' + activeAccountIdentity.email + ')';
        title += ', ' + activeAccountIdentity.planName + ' plan';
      } else if (activeAccountIdentity && activeRuntimeSource === 'user-api-key') {
        title += ', AGI Cloud sign-in: ' + activeAccountIdentity.displayName +
          ' (not used for provider billing)';
      }
      sessionIdentity.title = title;
      sessionIdentity.setAttribute('aria-label', spec.label +
        (showProviderIdentity && activeProviderIdentity ? ' using ' + activeProviderIdentity : '') + '. ' + title);
      sessionIdentity.style.display = 'inline-flex';
      renderComposerSignIn();
    }

    function renderNoWorkspaceIdentity() {
      if (!sessionIdentity || !sessionBoundaryLabel || !sessionProviderLabel ||
          !sessionIdentitySeparator) return;
      sessionBoundaryLabel.textContent = 'No workspace';
      sessionProviderLabel.textContent = '';
      sessionIdentitySeparator.hidden = true;
      sessionIdentity.setAttribute('data-boundary', 'none');
      sessionIdentity.title =
        'Open a workspace before choosing a Local, Your key, or Managed Cloud developer-session boundary.';
      sessionIdentity.setAttribute('aria-label', sessionIdentity.title);
      sessionIdentity.style.display = 'inline-flex';
    }

    function renderBlockedWorkspaceIdentity() {
      if (!sessionIdentity || !sessionBoundaryLabel || !sessionProviderLabel ||
          !sessionIdentitySeparator) return;
      sessionBoundaryLabel.textContent = 'Restricted workspace';
      sessionProviderLabel.textContent = '';
      sessionIdentitySeparator.hidden = true;
      sessionIdentity.setAttribute('data-boundary', 'none');
      sessionIdentity.title =
        'Workspace Trust is required before a Local, Your key, or Managed Cloud developer session can access this project.';
      sessionIdentity.setAttribute('aria-label', sessionIdentity.title);
      sessionIdentity.style.display = 'inline-flex';
    }

    function updateProviderBadge(providerLabel) {
      activeProviderIdentity = providerLabel || '';
      renderSessionIdentity();
    }

    function updateRuntimePill(source) {
      // Runtime/account messages can arrive in either order after reload. Once
      // the host has declared this workspace runtime unavailable, a stale model
      // or meter event must not replace that honest state with a usable Local,
      // BYOK, or Managed Cloud claim.
      if (runtimeBlock !== null && source !== 'runtime-unavailable') return;
      activeRuntimeSource = source;
      renderSessionIdentity();
      renderSearchSetup();
    }

    function renderSearchSetup() {
      var setup = document.getElementById('plusMenuSearchSetup');
      if (!setup) return;
      var show = webSearchNeedsKey === true &&
        (activeRuntimeSource === 'user-api-key' || activeRuntimeSource === 'unbounded');
      setup.hidden = !show;
      setup.disabled = !show;
    }

    function applyAuthoritativeSessionBoundary(trustMode, provider, keyStatus) {
      var sameBoundary = sessionBoundaryAuthoritative && activeSessionTrustMode === trustMode &&
        activeProviderIdentity === (provider || '');
      if (keyStatus) activeKeyStatus = keyStatus;
      else if (!sameBoundary) activeKeyStatus = 'unknown';
      activeSessionTrustMode = trustMode;
      sessionBoundaryAuthoritative = true;
      activeProviderIdentity = provider || '';
      updateRuntimePill(trustMode === 'local'
        ? 'unbounded'
        : trustMode === 'byok'
          ? 'user-api-key'
          : 'managed-plan');
      renderBrowseAvailability();
    }

    function resetAuthoritativeSessionBoundary() {
      sessionBoundaryAuthoritative = false;
      renderComposerSignIn();
      renderSessionIdentity();
      renderBrowseAvailability();
    }

    function renderBrowseAvailability() {
      if (!plusMenuBrowse) return;
      var blocked = webSearchDenial !== null && sessionBoundaryAuthoritative &&
        activeRuntimeSource === 'managed-plan';
      var description = plusMenuBrowse.querySelector('.plus-menu-description');
      if (description && description.dataset.available === undefined) {
        description.dataset.available = description.textContent;
      }
      plusMenuBrowse.disabled = blocked;
      if (description) {
        description.textContent = blocked ? webSearchDenial.title : description.dataset.available;
      }
      if (blocked) plusMenuBrowse.title = webSearchDenial.message;
      else plusMenuBrowse.removeAttribute('title');
      if (blocked && browseWebEnabled) setBrowseWebEnabled(false);
    }

    function renderUsageBuckets(payload) {
      if (!meterBuckets) return;
      meterBuckets.textContent = '';
      var rows = (payload && payload.buckets) || [];
      var emptyLabel = (payload && payload.bucketsEmptyLabel) || null;
      var credits = (payload && payload.credits) || null;
      if (rows.length === 0 && emptyLabel === null && credits === null) {
        meterBuckets.style.display = 'none';
        return;
      }
      if (rows.length === 0) {
        var emptyItem = document.createElement('li');
        emptyItem.className = 'usage-bucket-row';
        emptyItem.textContent = emptyLabel;
        meterBuckets.appendChild(emptyItem);
      } else {
        rows.forEach(function(row) {
          var item = document.createElement('li');
          item.className = row.binding ? 'usage-bucket-row binding' : 'usage-bucket-row';
          var label = document.createElement('span');
          label.className = 'usage-bucket-label';
          label.textContent = row.label;
          var remaining = document.createElement('span');
          remaining.className = 'usage-bucket-remaining';
          remaining.textContent = row.remainingLabel;
          var reset = document.createElement('span');
          reset.className = 'usage-bucket-reset';
          reset.textContent = row.resetsIn || 'No reset pending';
          item.appendChild(label);
          item.appendChild(remaining);
          item.appendChild(reset);
          meterBuckets.appendChild(item);
        });
      }
      if (credits !== null) {
        var creditItem = document.createElement('li');
        creditItem.className = 'usage-bucket-row usage-credit-row';
        var creditLabel = document.createElement('span');
        creditLabel.className = 'usage-bucket-label';
        creditLabel.textContent = credits.label;
        var creditBalance = document.createElement('span');
        creditBalance.className = 'usage-bucket-remaining';
        creditBalance.textContent = credits.balanceLabel;
        var creditSpendability = document.createElement('span');
        creditSpendability.className = 'usage-bucket-reset';
        creditSpendability.textContent = credits.spendabilityLabel;
        var creditTopUp = document.createElement('button');
        creditTopUp.type = 'button';
        creditTopUp.className = 'usage-credit-topup';
        creditTopUp.textContent = credits.topUpLabel;
        creditTopUp.addEventListener('click', function() {
          vscode.postMessage({ type: 'manageBilling' });
        });
        creditItem.appendChild(creditLabel);
        creditItem.appendChild(creditBalance);
        creditItem.appendChild(creditSpendability);
        creditItem.appendChild(creditTopUp);
        meterBuckets.appendChild(creditItem);
      }
      meterBuckets.style.display = meterCollapsed ? 'none' : 'block';
    }

    function renderUsageMeter(payload) {
      lastUsageMeterPayload = payload;
      if (accountNotice !== null && runtimeBlock === null) {
        // The notice is the account's whole state; a meter or a "sign in again"
        // beside it would say the opposite.
        if (usageMeterBanner) usageMeterBanner.style.display = 'none';
        if (usageMeterCollapsed) usageMeterCollapsed.style.display = 'none';
        renderUsageBuckets(null);
        return;
      }
      if (runtimeBlock !== null) {
        if (usageMeterBanner) usageMeterBanner.style.display = 'none';
        if (usageMeterCollapsed) usageMeterCollapsed.style.display = 'none';
        renderUsageBuckets(null);
        if (runtimeBlock === 'workspace-required') renderNoWorkspaceIdentity();
        else if (runtimeBlock === 'workspace-untrusted') renderBlockedWorkspaceIdentity();
        else updateRuntimePill('runtime-unavailable');
        return;
      }
      if (!sessionBoundaryAuthoritative && activeAccountStatus !== 'expired') {
        updateRuntimePill(payload.managedDeveloperEligible === false && payload.ownRoute !== true
          ? 'managed-unavailable'
          : payload.source);
      }

      if (!usageMeterBanner || !meterFill || !meterText || !meterReset || !upgradeBtn ||
          !meterBarWrap || !meterCloudIcon) return;

      var bucketsPayload = null;
      cloudGateCopy = null;

      // Reset all conditional elements
      meterCloudIcon.style.display = 'none';
      meterBarWrap.style.display = 'none';
      upgradeBtn.style.display = 'none';
      usageMeterBanner.classList.remove('warn');
      upgradeBtn.textContent = 'Upgrade';
      upgradeBtn.dataset.action = 'upgrade';
      if (meterCollapsedLabel) meterCollapsedLabel.textContent = 'Usage';
      meterText.title = '';

      if (activeAccountStatus === 'expired') {
        meterText.textContent = L10N.cloudSessionExpired;
        meterReset.textContent = L10N.localStillAvailable;
        upgradeBtn.textContent = L10N.signInAgain;
        upgradeBtn.dataset.action = 'account';
        upgradeBtn.style.display = 'inline-block';
        usageMeterBanner.classList.add('warn');
        if (meterCollapsedLabel) meterCollapsedLabel.textContent = L10N.accountNeedsAttention;
      } else if (payload.managedDeveloperEligible === false && payload.accountPlanTier &&
          payload.ownRoute !== true) {
        meterCloudIcon.style.display = 'inline';
        var planLabel = payload.accountPlanLabel || payload.accountPlanTier;
        var paidPlanNeedsAttention = payload.accountPlanNeedsBilling === true;
        var neededPlan = payload.developerAccessPlanLabel || 'a paid plan';
        // The empty state carries the full sentence; the banner is one short line
        // that fits beside the button in a narrow sidebar.
        meterText.textContent = paidPlanNeedsAttention
          ? planLabel + ' subscription needs attention'
          : 'Needs ' + neededPlan;
        if (!paidPlanNeedsAttention) meterText.title = 'Cloud coding needs ' + neededPlan;
        meterReset.textContent = '';
        upgradeBtn.textContent = paidPlanNeedsAttention ? 'Manage billing' : 'Upgrade';
        upgradeBtn.dataset.action = paidPlanNeedsAttention ? 'billing' : 'upgrade';
        upgradeBtn.style.display = 'inline-block';
        if (paidPlanNeedsAttention) usageMeterBanner.classList.add('warn');
        if (meterCollapsedLabel) meterCollapsedLabel.textContent = paidPlanNeedsAttention
          ? 'Billing needs attention'
          : 'Upgrade for Cloud';
        if (!paidPlanNeedsAttention) {
          cloudGateCopy = {
            headline: 'Cloud coding needs ' + neededPlan,
            copy: 'Use your own key or a local model, or upgrade.'
          };
        }
      } else if (payload.source === 'unbounded' || payload.source === 'user-api-key') {
        // Neither route has an AGI quota, so the meter has nothing to meter.
        // The route is named in the header, and billing lives in Account & usage.
        usageMeterBanner.style.display = 'none';
        usageMeterCollapsed.style.display = 'none';
        renderUsageBuckets(null);
        applyCloudGateCopy();
        return;
      } else if (payload.remaining !== null && payload.remaining > 0 && !payload.showUpgrade) {
        // Comfortably inside every limit: nothing to warn about, so no row on
        // every chat. Usage stays one click away in Account & usage.
        usageMeterBanner.style.display = 'none';
        usageMeterCollapsed.style.display = 'none';
        renderUsageBuckets(null);
        applyCloudGateCopy();
        return;
      } else {
        // managed-plan, near or at a limit, or usage that could not be read
        bucketsPayload = payload;
        meterBarWrap.style.display = payload.remaining !== null ? 'flex' : 'none';
        var pct = payload.remaining !== null ? payload.remaining * 100 : 100;
        var usedPct = 100 - pct;
        var fillColor = pct < 20 ? 'var(--agi-vscode-terra)' : pct < 40 ? 'var(--warning)' : 'var(--accent-teal)';
        meterFill.style.width = Math.max(0, Math.min(100, usedPct)) + '%';
        meterFill.style.background = fillColor;
        if (meterProgress) {
          meterProgress.setAttribute('aria-valuenow', String(Math.round(usedPct)));
          meterProgress.setAttribute('aria-valuetext', Math.round(usedPct) + '% of plan usage used');
        }
        var exhausted = payload.remaining !== null && payload.remaining <= 0;
        meterText.textContent = exhausted
          ? 'Plan limit reached'
          : 'Usage: ' + (payload.usageLabel || 'Cloud usage unavailable');
        meterReset.textContent = payload.resetsIn || '';
        if (exhausted && meterCollapsedLabel) meterCollapsedLabel.textContent = 'Plan limit reached';
        if (payload.showUpgrade) {
          upgradeBtn.style.display = 'inline-block';
          usageMeterBanner.classList.add('warn');
        }
      }

      // The banner is the one line; the per-limit rows appear near a limit, or
      // when there are none to read, which the empty row says.
      var showBucketRows = bucketsPayload !== null &&
        (payload.showUpgrade || (payload.buckets || []).length === 0);
      renderUsageBuckets(showBucketRows ? bucketsPayload : null);
      applyCloudGateCopy();

      // Apply collapsed state without hiding the banner if it should be visible
      if (meterCollapsed) {
        usageMeterBanner.style.display = 'none';
        usageMeterCollapsed.style.display = 'flex';
      } else {
        usageMeterBanner.style.display = 'flex';
        usageMeterCollapsed.style.display = 'none';
      }
    }

    // Dismiss (collapse) button
    if (meterDismissBtn) {
      meterDismissBtn.addEventListener('click', function() {
        applyMeterCollapsed(true);
        vscode.postMessage({ type: 'dismissUsageMeter' });
      });
    }

    // Restore (expand) button
    if (meterRestoreBtn) {
      meterRestoreBtn.addEventListener('click', function() {
        applyMeterCollapsed(false);
        vscode.postMessage({ type: 'restoreUsageMeter' });
      });
    }

    if (runtimeSettingsBtn) {
      runtimeSettingsBtn.addEventListener('click', function() {
        vscode.postMessage({
          type: runtimeBlock === 'workspace-required'
            ? 'openWorkspace'
            : runtimeBlock === 'workspace-untrusted'
              ? 'manageWorkspaceTrust'
              : runtimeCliMissing
                ? 'installCli'
                : 'openSettings'
        });
      });
    }

    if (runtimeRetryBtn) {
      runtimeRetryBtn.addEventListener('click', function() {
        if (runtimeRetryBtn.disabled) return;
        vscode.postMessage({ type: 'retryRuntime' });
      });
    }

    // Upgrade button, opens pricing page via extension host
    if (upgradeBtn) {
      upgradeBtn.addEventListener('click', function() {
        vscode.postMessage({
          type: upgradeBtn.dataset.action === 'account'
            ? 'openAccount'
            : upgradeBtn.dataset.action === 'billing'
              ? 'manageBilling'
              : 'upgradeClicked'
        });
      });
    }

    // ── State ─────────────────────────────────────────────────────────────────
    let streaming = false;
    let mentionIndex = -1;
    let mentionStart = -1;
    let mentionQuery = null;
    let pendingFileReferences = [];
    var sentComposerState = null;
    const savedComposerState = vscode.getState() || {};
    const composerDrafts = new Map(
      Array.isArray(savedComposerState.composerDrafts)
        ? savedComposerState.composerDrafts.filter(function(entry) {
            return Array.isArray(entry) &&
              (entry[0] === null || typeof entry[0] === 'string') &&
              typeof entry[1] === 'string';
          })
        : []
    );
    if (!composerDrafts.has(null) && typeof savedComposerState.composerDraft === 'string') {
      composerDrafts.set(null, savedComposerState.composerDraft);
    }
    // What the composer holds that the person did not write, by thread and for the one shown.
    const composerDraftsAdded = new Map(
      Array.isArray(savedComposerState.composerDraftsAdded)
        ? savedComposerState.composerDraftsAdded.filter(function(entry) {
            return Array.isArray(entry) && Array.isArray(entry[1]);
          })
        : []
    );
    let composerAdded = [];
    let composerThreadId = null;
    let awaitingComposerThread = typeof savedComposerState.composerThreadId === 'string';
    let activePlanCard = null;
    let todoCard = null;
    let currentAssistantEl = null;
    let accumulatedContent = '';
    let turnSources = [];
    let pendingAttachmentCount = 0;
    let browseWebEnabled = false;
    let followUpBehavior = '${followUpBehaviorLiteral}';
    let enterBehavior = 'enter';
    let escapeStops = false;
    let followUpStatusTimer = null;
    let clientMessageSeq = 0;
    // The turn a Retry resends. Cleared by a new conversation so a retry can
    // never revive a prompt from a session the user has left.
    let lastSendPayload = null;
    let activeQueuedClientMessageId = null;

    // Words that are being dictated are a message being written, though the box is still empty.
    function draftBegun() {
      return dictationPending || userInput.value.trim() !== '';
    }

    function syncSendState() {
      var hasContent = userInput.value.trim() !== '' || pendingAttachmentCount > 0;
      sendBtn.disabled = composerBlocked() || awaitingComposerThread || !hasContent;
      var waiting = frontApproval();
      if (!waiting) return;
      if (waiting.draftBefore && !draftBegun()) waiting.draftBefore = false;
      syncFollowUpButton();
      syncComposerPlaceholder();
    }

    function syncComposerAvailability() {
      var blocked = composerBlocked();
      userInput.disabled = blocked;
      if (plusBtn) plusBtn.disabled = blocked;
      if (modelPill) modelPill.disabled = blocked;
      if (controlsSummary) controlsSummary.disabled = blocked;
      syncSendState();
      if (blocked) {
        closeModelPopover();
        if (plusMenu) plusMenu.classList.remove('open');
        setBrowseWebEnabled(false);
      }
    }

    function setRuntimeRetryBusy(busy) {
      if (!runtimeRetryBtn) return;
      runtimeRetryBtn.disabled = busy;
      runtimeRetryBtn.textContent = busy ? L10N.checking : L10N.tryAgain;
    }

    function renderAccountNotice(payload) {
      var focusWasInComposer = document.activeElement === userInput;
      accountNotice = payload || null;
      var inputArea = document.querySelector('.input-area');
      if (!accountNoticeEl || !accountNoticeTitleEl || !accountNoticeMessageEl ||
          !accountNoticePrimaryBtn || !accountNoticeSecondaryBtn) return;
      if (accountNotice === null) {
        accountNoticeEl.hidden = true;
        if (inputArea) inputArea.classList.remove('account-blocked');
      } else {
        accountNoticeTitleEl.textContent = accountNotice.title;
        accountNoticeMessageEl.textContent = accountNotice.message;
        accountNoticePrimaryBtn.textContent = accountNotice.actionLabel;
        // Signing out is the way on for a deleted account, so it is not offered twice.
        accountNoticeSecondaryBtn.hidden = accountNotice.action === 'sign-out';
        accountNoticeSecondaryBtn.textContent = activeAccountStatus === 'signed-out'
          ? L10N.accountNoticeDismiss
          : L10N.accountNoticeSignOut;
        accountNoticeEl.hidden = false;
        if (inputArea) inputArea.classList.add('account-blocked');
        if (focusWasInComposer) focusUnasked(accountNoticeTitleEl);
      }
      syncComposerAvailability();
      if (lastUsageMeterPayload) renderUsageMeter(lastUsageMeterPayload);
      renderHeaderAccount();
      renderComposerSignIn();
    }

    if (accountNoticePrimaryBtn) {
      accountNoticePrimaryBtn.addEventListener('click', function () {
        vscode.postMessage({ type: 'resolveAccountNotice', payload: { kind: 'primary' } });
      });
    }
    if (accountNoticeSecondaryBtn) {
      accountNoticeSecondaryBtn.addEventListener('click', function () {
        if (activeAccountStatus === 'signed-out') {
          vscode.postMessage({ type: 'resolveAccountNotice', payload: { kind: 'dismiss' } });
        } else {
          vscode.postMessage({ type: 'openSurface', payload: { surfaceId: 'signOut' } });
        }
      });
    }

    function renderRuntimeProbing() {
      if (!runtimeStatusEl || !runtimeStatusTitleEl || !runtimeStatusMessageEl) return;
      runtimeStatusTitleEl.textContent = 'Checking the developer runtime…';
      runtimeStatusMessageEl.textContent =
        'Starting the AGI CLI and asking it which models this workspace can reach.';
      runtimeStatusEl.style.display = 'flex';
      setRuntimeRetryBusy(true);
    }

    function renderRuntimeAvailability(status, message) {
      var focusWasInRecovery = document.activeElement === runtimeStatusTitleEl ||
        document.activeElement === runtimeSettingsBtn || document.activeElement === runtimeRetryBtn;
      if (status === 'probing') {
        runtimeBlock = status;
        renderOnboardingWorkspaceState(status);
        updateRuntimePill('runtime-unavailable');
        runtimeSettingsBtn.hidden = true;
        var pendingHeadline = document.getElementById('emptyStateHeadline');
        var pendingCopy = document.getElementById('emptyStateCopy');
        if (pendingHeadline) pendingHeadline.textContent = 'Checking the developer runtime…';
        if (pendingCopy) pendingCopy.textContent = 'Connecting to the CLI for this workspace.';
        syncComposerPlaceholder();
        syncComposerAvailability();
        renderRuntimeProbing();
        if (focusWasInRecovery) focusAfterOnboarding();
        return;
      }
      setRuntimeRetryBusy(false);
      runtimeSettingsBtn.hidden = false;
      runtimeBlock = status === 'ready' ? null : status;
      renderOnboardingWorkspaceState(status);
      var headline = document.getElementById('emptyStateHeadline');
      var copy = document.getElementById('emptyStateCopy');
      if (status === 'ready') {
        runtimeStatusEl.style.display = 'none';
        if (headline) headline.textContent = 'Start a conversation';
        if (copy) copy.textContent =
          'Ask about your code or describe a change.';
        if (lastUsageMeterPayload) renderUsageMeter(lastUsageMeterPayload);
      } else {
        var workspaceRequired = status === 'workspace-required';
        var workspaceUntrusted = status === 'workspace-untrusted';
        runtimeStatusTitleEl.textContent = workspaceRequired
          ? L10N.openWorkspaceToBegin
          : workspaceUntrusted
            ? L10N.restrictedMode
            : L10N.runtimeNeedsSetup;
        runtimeStatusMessageEl.textContent = message || (workspaceRequired
          ? L10N.openFolderToBegin
          : workspaceUntrusted
            ? L10N.trustWorkspaceFirst
            : L10N.cliUnavailable);
        runtimeSettingsBtn.textContent = workspaceRequired
          ? L10N.openFolder
          : workspaceUntrusted
            ? L10N.manageTrust
            : runtimeCliMissing
              ? L10N.installCli
              : L10N.openSetup;
        runtimeStatusEl.style.display = 'flex';
        if (headline) headline.textContent = workspaceRequired
          ? 'Open a workspace'
          : workspaceUntrusted
            ? 'Review this workspace first'
            : 'Connect the developer runtime';
        if (copy) copy.textContent = workspaceRequired
          ? 'Choose a folder to establish the developer-session scope.'
          : workspaceUntrusted
            ? 'Project context and tools stay disabled until you trust this workspace.'
            : 'AGI starts the AGI CLI in this folder to read files and run commands. Chat is ready once it connects.';
        if (usageMeterBanner) usageMeterBanner.style.display = 'none';
        if (usageMeterCollapsed) usageMeterCollapsed.style.display = 'none';
        renderUsageBuckets(null);
        if (workspaceRequired) renderNoWorkspaceIdentity();
        if (workspaceUntrusted) renderBlockedWorkspaceIdentity();
        if (!workspaceRequired && !workspaceUntrusted) updateRuntimePill('runtime-unavailable');
      }
      syncComposerPlaceholder();
      syncComposerAvailability();
      if (focusWasInRecovery) focusAfterOnboarding();
    }

    // ── Helpers ───────────────────────────────────────────────────────────────
    var MODE_LABELS = ${serializeForInlineScript(DEVELOPER_AGENT_MODE_LABELS)};
    var MODE_ICONS = ${serializeForInlineScript(DEVELOPER_MODE_ICONS)};
    var EFFORT_LABELS = ${serializeForInlineScript(EFFORT_LABEL)};
    function modeLabel(value) {
      if (value === 'auto' && activeEditAutomatically) return '${EDIT_AUTOMATICALLY_LABEL}';
      return Object.prototype.hasOwnProperty.call(MODE_LABELS, value) ? MODE_LABELS[value] : '';
    }
    function modeIcon(value) {
      return Object.prototype.hasOwnProperty.call(MODE_ICONS, value) ? MODE_ICONS[value] : '';
    }
    function effortLabel(value) {
      return Object.prototype.hasOwnProperty.call(EFFORT_LABELS, value) ? EFFORT_LABELS[value] : '';
    }
    function shownEffort(value) {
      var label = effortLabel(value);
      return label.charAt(0).toUpperCase() + label.slice(1);
    }

    var currentModelLabel = 'Auto';
    // A local model id carries its publisher ("qwen/qwen4-35b-a3b"), which ate
    // the narrow pill before the part that tells two models apart. The pill
    // shows the model's own name; its title keeps the full id.
    function pillModelName(label) {
      var text = String(label || '');
      var slash = text.lastIndexOf('/');
      return slash > 0 && slash < text.length - 1 && text.indexOf(' ') === -1
        ? text.slice(slash + 1)
        : text;
    }
    function renderModelPill() {
      if (!modelPill) return;
      var effortShort = effortLabel(activeEffort);
      var nameEl = document.createElement('span');
      nameEl.className = 'model-pill-name';
      nameEl.textContent = pillModelName(currentModelLabel);
      modelPill.replaceChildren(nameEl);
      if (activeSupportsEffort && effortShort) {
        var effortEl = document.createElement('span');
        effortEl.className = 'model-pill-effort';
        effortEl.textContent = ' ' + shownEffort(activeEffort);
        modelPill.appendChild(effortEl);
      }
      modelPill.title = activeSupportsEffort && effortShort
        ? currentModelLabel + ', ' + effortShort + ' effort'
        : currentModelLabel;
      modelPill.setAttribute('aria-label', 'Model: ' + modelPill.title);
      syncEffortChoices();
    }

    function renderControlsSummary() {
      if (!controlsSummary) return;
      var mode = modeLabel(activeMode);
      var modeIconEl = document.createElement('span');
      modeIconEl.className = 'codicon codicon-' + modeIcon(activeMode) + ' controls-summary__icon';
      modeIconEl.setAttribute('aria-hidden', 'true');
      var modeLabelEl = document.createElement('span');
      modeLabelEl.className = 'controls-summary__label';
      modeLabelEl.textContent = mode;
      controlsSummary.replaceChildren(modeIconEl, modeLabelEl);
      renderModelPill();
      var fullLabel = 'Mode: ' + mode;
      controlsSummary.title = fullLabel;
      controlsSummary.setAttribute('aria-label', fullLabel);
      renderComposerSignIn();
    }

    function formatContextTokens(count) {
      if (count < 1000) return String(count);
      if (count < 1000000) return (count / 1000).toFixed(count < 10000 ? 1 : 0) + 'k';
      return (count / 1000000).toFixed(1) + 'M';
    }

    var shortenChat = document.getElementById('shortenChat');
    shortenChat.addEventListener('click', function() {
      vscode.postMessage({ type: 'runSlashCommand', payload: { name: '/compact' } });
    });

    function offerShorterChat() {
      shortenChat.hidden = !contextUsageMeasurement;
      shortenChat.title = contextUsageEl.title + '\\n' + L10N.shortenChat;
      shortenChat.setAttribute('aria-label', L10N.shortenChat + '. ' + contextUsageEl.title);
    }

    function clearContextUsage() {
      contextUsageMeasurement = null;
      if (!contextUsageEl) return;
      shortenChat.hidden = true;
      contextUsageEl.textContent = '';
      contextUsageEl.className = 'context-usage';
      contextUsageEl.removeAttribute('title');
      ['role', 'aria-valuemin', 'aria-valuemax', 'aria-valuenow', 'aria-label'].forEach(function (name) {
        contextUsageEl.removeAttribute(name);
      });
      announceContextLimit(false);
    }

    var MOD_KEY_LABEL = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '') ? 'Cmd' : 'Ctrl';
    var contextLimitAnnounced = false;
    var contextWarningPercent = ${DEFAULT_CONTEXT_WARNING_PERCENT};
    var contextUsageMeasurement = null;

    function announceContextLimit(show, pct) {
      if (!contextLimitNotice) return;
      if (!show) {
        contextLimitAnnounced = false;
        contextLimitNotice.hidden = true;
        contextLimitNotice.textContent = '';
        return;
      }
      if (contextLimitAnnounced) return;
      contextLimitAnnounced = true;
      contextLimitNotice.hidden = false;
      contextLimitNotice.textContent =
        'This chat has used ' + pct + '% of the model\u2019s context. Older messages may be dropped; start a new chat to keep full context.';
    }

    function renderContextUsage(usedTokens, contextWindow) {
      if (!contextUsageEl) return;
      if (typeof usedTokens !== 'number' || !isFinite(usedTokens) || usedTokens <= 0) {
        clearContextUsage();
        return;
      }
      contextUsageMeasurement = { usedTokens: usedTokens, contextWindow: contextWindow };
      var used = formatContextTokens(usedTokens);
      if (typeof contextWindow !== 'number' || !isFinite(contextWindow) || contextWindow <= 0) {
        contextUsageEl.textContent = used + ' tok';
        contextUsageEl.className = 'context-usage visible';
        contextUsageEl.title = pluralText(L10N.contextUsedUnknownWindow, usedTokens);
        offerShorterChat();
        announceContextLimit(false);
        return;
      }
      var usagePercent = (usedTokens / contextWindow) * 100;
      var pct = Math.min(100, Math.round(usagePercent));
      var warn = contextWarningPercent > 0 && usedTokens >= contextWindow * contextWarningPercent / 100;
      // From 75% the composer shows a compact "82%" with a small ring; the full
      // figures are its accessible name and tooltip (lead decision for F14).
      var fullUsage = pluralText(L10N.contextUsed, contextWindow, {
        used: usedTokens.toLocaleString(),
        percent: pct,
      });
      contextUsageEl.textContent = pct + '%';
      contextUsageEl.className = 'context-usage visible' +
        (warn ? ' is-critical' : pct >= 75 ? ' is-high' : '');
      contextUsageEl.title = fullUsage;
      contextUsageEl.setAttribute('role', 'meter');
      contextUsageEl.setAttribute('aria-valuemin', '0');
      contextUsageEl.setAttribute('aria-valuemax', '100');
      contextUsageEl.setAttribute('aria-valuenow', String(pct));
      contextUsageEl.setAttribute('aria-label', fullUsage);
      contextUsageEl.style.setProperty('--context-pct', String(pct));
      announceContextLimit(warn, pct);
      offerShorterChat();
    }

    function addErrorMessage(presentation, asNotice) {
      var block = document.createElement('div');
      block.className = asNotice ? 'message error notice' : 'message error';
      block.setAttribute('data-error-category', presentation.category || 'unknown');
      var headline = document.createElement('div');
      headline.className = 'error-headline';
      var errorIcon = document.createElement('span');
      errorIcon.className = 'codicon codicon-' + (asNotice ? 'info' : 'error');
      errorIcon.setAttribute('aria-hidden', 'true');
      headline.append(errorIcon, presentation.headline);
      block.appendChild(headline);

      var canRetry = presentation.retryable === true && lastSendPayload !== null;
      var canContinueElsewhere = Boolean(presentation.alternative) && lastSendPayload !== null;
      if (
        canRetry ||
        canContinueElsewhere ||
        presentation.detail ||
        presentation.action ||
        presentation.continuation
      ) {
        var actions = document.createElement('div');
        actions.className = 'error-actions';
        if (canRetry) {
          var retry = document.createElement('button');
          retry.type = 'button';
          retry.className = 'error-retry';
          retry.textContent = L10N.retry;
          retry.addEventListener('click', function() {
            if (retry.disabled) return;
            retry.disabled = true;
            resendLastTurn(block);
          });
          actions.appendChild(retry);
        }
        if (presentation.continuation) {
          var goOn = document.createElement('button');
          goOn.type = 'button';
          goOn.className = 'error-retry';
          goOn.dataset.action = 'continue-turn';
          goOn.textContent = presentation.continuation.label;
          goOn.addEventListener('click', function () {
            if (streaming || composerBlocked() || awaitingComposerThread) return;
            sendMessage(undefined, presentation.continuation.label);
          });
          actions.appendChild(goOn);
        }
        if (canContinueElsewhere) {
          var continueWith = document.createElement('button');
          continueWith.type = 'button';
          continueWith.className = 'error-retry';
          continueWith.dataset.action = 'continue-with-model';
          continueWith.textContent = presentation.alternative.label;
          if (presentation.alternative.onDevice) {
            continueWith.dataset.onDevice = 'true';
            continueWith.title = 'Runs on this device with no sign-in or key. Nothing leaves this machine.';
            var onDeviceHint = document.createElement('div');
            onDeviceHint.className = 'error-hint';
            onDeviceHint.textContent = 'Or keep going without signing in, on a model on this device.';
            block.appendChild(onDeviceHint);
          }
          continueWith.addEventListener('click', function () {
            if (continueWith.disabled) return;
            continueWith.disabled = true;
            vscode.postMessage({
              type: 'selectModel',
              payload: { modelId: presentation.alternative.model },
            });
            resendLastTurn(block, presentation.alternative.model);
          });
          actions.appendChild(continueWith);
        }
        if (presentation.action) {
          var unlock = document.createElement('button');
          unlock.type = 'button';
          unlock.className = 'error-retry';
          unlock.dataset.action = presentation.action.kind;
          unlock.textContent = presentation.action.label;
          unlock.addEventListener('click', function () {
            vscode.postMessage({
              type: 'resolveTurnFailure',
              payload: presentation.action.provider
                ? { kind: presentation.action.kind, provider: presentation.action.provider }
                : { kind: presentation.action.kind },
            });
          });
          // Signing in is the main way forward; the on-device model is the other.
          var onDeviceOffer = actions.querySelector('[data-on-device="true"]');
          if (onDeviceOffer) actions.insertBefore(unlock, onDeviceOffer);
          else actions.appendChild(unlock);
        }
        if (presentation.detail) {
          // A native <details> put the whole hit target on 11px of inline text.
          // The toggle is a full-width row so a click anywhere on it opens.
          var details = document.createElement('div');
          details.className = 'error-details';
          var toggle = document.createElement('button');
          toggle.type = 'button';
          toggle.className = 'error-details-toggle';
          toggle.setAttribute('aria-expanded', 'false');
          var chevron = document.createElement('span');
          chevron.className = 'error-details-toggle__chevron codicon codicon-chevron-right';
          chevron.setAttribute('aria-hidden', 'true');
          var toggleLabel = document.createElement('span');
          toggleLabel.textContent = L10N.details;
          toggle.appendChild(chevron);
          toggle.appendChild(toggleLabel);
          var body = document.createElement('div');
          body.className = 'error-detail-text';
          body.textContent = presentation.detail;
          body.hidden = true;
          toggle.addEventListener('click', function () {
            var open = body.hidden;
            body.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
          });
          details.appendChild(toggle);
          details.appendChild(body);
          actions.appendChild(details);
        }
        block.appendChild(actions);
      }

      messagesEl.appendChild(block);
      followTranscriptEnd();
      return block;
    }

    function renderMcpAuthCard(server) {
      var cards = messagesEl.querySelectorAll('.mcp-auth-card');
      for (var i = 0; i < cards.length; i++) {
        if (cards[i].dataset.server === server && cards[i].dataset.state !== 'done') return;
      }
      var card = addMessage('system', fillText(L10N.mcpAuthRequired, { server: server }));
      card.classList.add('mcp-auth-card');
      card.dataset.server = server;
      card.setAttribute('role', 'status');
      var actions = document.createElement('div');
      actions.className = 'error-actions';
      var reconnect = document.createElement('button');
      reconnect.type = 'button';
      reconnect.className = 'error-retry';
      reconnect.textContent = L10N.mcpReconnect;
      reconnect.addEventListener('click', function () {
        if (reconnect.disabled) return;
        reconnect.disabled = true;
        reconnect.textContent = L10N.mcpReconnecting;
        card.dataset.state = 'pending';
        vscode.postMessage({ type: 'reconnectMcpServer', payload: { server: server } });
      });
      actions.appendChild(reconnect);
      card.appendChild(actions);
      followTranscriptEnd();
    }

    function settleMcpAuthCard(server, ok) {
      var cards = messagesEl.querySelectorAll('.mcp-auth-card');
      for (var i = 0; i < cards.length; i++) {
        var card = cards[i];
        if (card.dataset.server !== server || card.dataset.state === 'done') continue;
        var reconnect = card.querySelector('button');
        if (ok) {
          card.dataset.state = 'done';
          card.textContent = fillText(L10N.mcpReconnected, { server: server });
        } else if (reconnect) {
          delete card.dataset.state;
          reconnect.disabled = false;
          reconnect.textContent = L10N.mcpReconnect;
        }
      }
    }

    function resendLastTurn(errorBlock, model) {
      if (lastSendPayload === null || composerBlocked()) return;
      if (errorBlock && errorBlock.parentNode) errorBlock.parentNode.removeChild(errorBlock);
      var retryPayload = {};
      for (var key in lastSendPayload) {
        if (Object.prototype.hasOwnProperty.call(lastSendPayload, key)) {
          retryPayload[key] = lastSendPayload[key];
        }
      }
      delete retryPayload.followUpBehavior;
      retryPayload.retryOf = lastSendPayload.clientMessageId;
      if (model) retryPayload.model = model;
      retryPayload.clientMessageId = 'msg-' + Date.now() + '-' + (++clientMessageSeq);
      lastSendPayload = retryPayload;
      showTyping();
      setStreaming(true);
      currentAssistantEl = null;
      accumulatedContent = '';
      activePlanCard = null;
      vscode.postMessage({ type: 'sendMessage', payload: retryPayload });
    }

    function mountEmptyState() {
      var mounted = emptyStateTemplate.cloneNode(true);
      messagesEl.appendChild(mounted);
      emptyStateEl = mounted;
      paintGettingStarted();
      renderComposerSignIn();
      applyCloudGateCopy();
      syncStartSuggestions();
      syncRecentChats();
    }

    var assistantSources = new WeakMap();
    var bookmarkButtonSequence = 0;

    function markReplyBookmark(button, bookmarked) {
      button.setAttribute('aria-pressed', String(bookmarked));
      button.title = bookmarked ? 'Remove reply bookmark' : 'Bookmark reply';
    }

    function settleMessageCopy(button, icon, copied) {
      icon.className = 'codicon ' + (copied ? 'codicon-check' : 'codicon-error');
      button.setAttribute('aria-label', copied ? L10N.copied : L10N.copyFailed);
      button.title = copied ? L10N.copied : L10N.copyFailed;
      setTimeout(function () {
        icon.className = 'codicon codicon-copy';
        button.setAttribute('aria-label', L10N.copyResponse);
        button.title = L10N.copy;
      }, 1500);
    }

    var answerRatingSeq = 0;

    function paintAnswerRating(row, rating) {
      row.dataset.rating = rating || '';
      var buttons = row.querySelectorAll('.message-action--rate');
      for (var i = 0; i < buttons.length; i++) {
        var button = buttons[i];
        var kind = button.dataset.rating;
        var pressed = kind === rating;
        var label = pressed ? L10N.removeRating : kind === 'up' ? L10N.goodResponse : L10N.badResponse;
        button.setAttribute('aria-pressed', pressed ? 'true' : 'false');
        button.setAttribute('aria-label', label);
        button.title = label;
        button.firstChild.className = 'codicon codicon-thumbs' + kind + (pressed ? '-filled' : '');
      }
    }

    function appendRatingButtons(row, messageEl, rating) {
      var key = 'answer-' + (++answerRatingSeq);
      row.dataset.answerKey = key;
      ['up', 'down'].forEach(function (kind) {
        var button = document.createElement('button');
        button.type = 'button';
        button.className = 'message-action message-action--rate';
        button.dataset.rating = kind;
        var ratingIcon = document.createElement('span');
        ratingIcon.setAttribute('aria-hidden', 'true');
        button.appendChild(ratingIcon);
        button.addEventListener('click', function () {
          var next = row.dataset.rating === kind ? null : kind;
          paintAnswerRating(row, next);
          vscode.postMessage({
            type: 'rateAnswer',
            payload: { key: key, text: assistantSources.get(messageEl) || '', rating: next },
          });
        });
        row.appendChild(button);
      });
      paintAnswerRating(row, rating || null);
    }

    function sourceLink(url) {
      try {
        var parsed = new URL(url);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed : null;
      } catch (error) {
        return null;
      }
    }

    function collectSources(sources) {
      for (var i = 0; i < sources.length; i++) {
        var source = sources[i];
        if (!source || !source.url) continue;
        var known = turnSources.some(function (entry) { return entry.url === source.url; });
        if (!known) turnSources.push({ url: source.url, title: source.title || '' });
      }
    }

    function appendSources(messageEl, sources) {
      var details = document.createElement('details');
      details.className = 'message-sources';
      var summary = document.createElement('summary');
      summary.textContent = pluralText(L10N.sources, sources.length);
      details.appendChild(summary);
      var list = document.createElement('ol');
      list.className = 'message-sources__list';
      for (var i = 0; i < sources.length; i++) {
        var item = document.createElement('li');
        var parsed = sourceLink(sources[i].url);
        var label = sources[i].title || sources[i].url;
        if (parsed) {
          var link = document.createElement('a');
          link.href = parsed.href;
          link.textContent = label;
          link.title = parsed.href;
          item.appendChild(link);
          var host = document.createElement('span');
          host.className = 'message-sources__host';
          host.textContent = parsed.hostname;
          item.appendChild(host);
        } else {
          item.textContent = label;
        }
        list.appendChild(item);
      }
      details.appendChild(list);
      messageEl.insertBefore(details, messageEl.querySelector('.message-actions'));
    }

    function appendMessageActions(messageEl, sourceText, meta, rating, messageIndex, bookmarked) {
      if (!messageEl || !sourceText) return;
      assistantSources.set(messageEl, sourceText);
      var previous = messagesEl.querySelectorAll('.message.assistant.message--latest');
      for (var i = 0; i < previous.length; i++) previous[i].classList.remove('message--latest');
      messageEl.classList.add('message--latest');
      var row = document.createElement('div');
      row.className = 'message-actions';
      var copy = document.createElement('button');
      copy.type = 'button';
      copy.className = 'message-action';
      copy.setAttribute('aria-label', L10N.copyResponse);
      copy.title = L10N.copy;
      var icon = document.createElement('span');
      icon.className = 'codicon codicon-copy';
      icon.setAttribute('aria-hidden', 'true');
      copy.appendChild(icon);
      copy.addEventListener('click', function () {
        var text = assistantSources.get(messageEl) || '';
        if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
          settleMessageCopy(copy, icon, false);
          return;
        }
        navigator.clipboard.writeText(text).then(
          function () { settleMessageCopy(copy, icon, true); },
          function () { settleMessageCopy(copy, icon, false); }
        );
      });
      row.appendChild(copy);
      appendRatingButtons(row, messageEl, rating);
      var regenerate = document.createElement('button');
      regenerate.type = 'button';
      regenerate.className = 'message-action message-action--regenerate';
      regenerate.setAttribute('aria-label', 'Regenerate response');
      regenerate.title = 'Regenerate';
      var regenerateIcon = document.createElement('span');
      regenerateIcon.className = 'codicon codicon-refresh';
      regenerateIcon.setAttribute('aria-hidden', 'true');
      regenerate.appendChild(regenerateIcon);
      regenerate.addEventListener('click', function () {
        vscode.postMessage({ type: 'regenerate' });
      });
      row.appendChild(regenerate);
      var branch = document.createElement('button');
      branch.type = 'button';
      branch.className = 'message-action';
      branch.title = L10N.branchFromAnswer;
      branch.setAttribute('aria-label', L10N.branchFromAnswerLabel);
      var branchIcon = document.createElement('span');
      branchIcon.className = 'codicon codicon-repo-forked';
      branchIcon.setAttribute('aria-hidden', 'true');
      branch.appendChild(branchIcon);
      branch.addEventListener('click', function () {
        var text = assistantSources.get(messageEl) || '';
        var occurrence = 0;
        var answers = messagesEl.querySelectorAll('.message.assistant');
        for (var i = 0; i < answers.length; i++) {
          if (answers[i] === messageEl) break;
          if (assistantSources.get(answers[i]) === text) occurrence++;
        }
        vscode.postMessage({
          type: 'messageAction',
          payload: { action: 'branchAnswer', text: text, occurrence: occurrence, composer: composerSnapshot() },
        });
      });
      row.appendChild(branch);
      var bookmark = document.createElement('button');
      bookmark.type = 'button';
      bookmark.className = 'message-action message-action--bookmark';
      bookmark.setAttribute('aria-label', 'Bookmark reply');
      const bookmarkButtonId = ++bookmarkButtonSequence;
      bookmark.dataset.bookmarkButton = String(bookmarkButtonId);
      if (typeof messageIndex === 'number') bookmark.dataset.replyIndex = String(messageIndex);
      markReplyBookmark(bookmark, bookmarked === true);
      var bookmarkIcon = document.createElement('span');
      bookmarkIcon.className = 'codicon codicon-bookmark';
      bookmarkIcon.setAttribute('aria-hidden', 'true');
      bookmark.appendChild(bookmarkIcon);
      bookmark.addEventListener('click', function () {
        var text = assistantSources.get(messageEl) || '';
        var occurrence = 0;
        var answers = messagesEl.querySelectorAll('.message.assistant');
        for (var i = 0; i < answers.length; i++) {
          if (answers[i] === messageEl) break;
          if (assistantSources.get(answers[i]) === text) occurrence++;
        }
        vscode.postMessage({
          type: 'messageAction',
          payload: {
            action: 'bookmarkAnswer',
            text: text,
            occurrence: occurrence,
            bookmarkButtonId: bookmarkButtonId,
            messageIndex: bookmark.dataset.replyIndex === undefined ? undefined : Number(bookmark.dataset.replyIndex)
          }
        });
      });
      row.appendChild(bookmark);
      if (meta && meta.label) appendAnswerMeta(row, meta);
      messageEl.appendChild(row);
    }

    function userActionButton(action, iconClass, title, label, messageEl) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'message-action';
      button.title = title;
      button.setAttribute('aria-label', label);
      var icon = document.createElement('span');
      icon.className = 'codicon ' + iconClass;
      icon.setAttribute('aria-hidden', 'true');
      button.appendChild(icon);
      button.addEventListener('click', function () {
        var text = messageEl.getAttribute('data-text') || '';
        var occurrence = 0;
        var bubbles = messagesEl.querySelectorAll('.message.user[data-text]');
        for (var i = 0; i < bubbles.length; i++) {
          if (bubbles[i] === messageEl) break;
          if (
            !bubbles[i].hasAttribute('data-delivery-state') &&
            bubbles[i].getAttribute('data-text') === text
          ) {
            occurrence++;
          }
        }
        vscode.postMessage({
          type: 'messageAction',
          payload: { action: action, text: text, occurrence: occurrence, composer: composerSnapshot() },
        });
      });
      return button;
    }

    function appendUserActions(messageEl, text) {
      if (!messageEl || !text) return;
      var row = document.createElement('div');
      row.className = 'message-actions message-actions--user';
      row.appendChild(userActionButton('resend', 'codicon-redo', L10N.resendMessage, L10N.resendMessageLabel, messageEl));
      row.appendChild(userActionButton('branch', 'codicon-repo-forked', L10N.branchFromMessage, L10N.branchFromMessageLabel, messageEl));
      messageEl.appendChild(row);
    }

    function prependAuthor(messageEl, label) {
      var author = document.createElement('span');
      author.className = 'visually-hidden';
      author.textContent = label + ' ';
      messageEl.insertBefore(author, messageEl.firstChild);
    }

    // Token and prompt-cache counts are receipts, not part of the answer: they
    // sit behind the model label in the reply's action row, where a keyboard or
    // screen reader user opens them like any other disclosure.
    function answerMeta(payload) {
      if (!payload) return null;
      var tokens = (payload.inputTokens || 0) + (payload.outputTokens || 0);
      var cache = promptCacheUsage(payload);
      if (!payload.modelLabel && !cache) return null;
      return {
        label: payload.modelLabel || L10N.promptCache,
        detail: payload.modelLabel && tokens > 0
          ? pluralText(L10N.answerTokens, tokens, {
              model: payload.modelLabel,
              input: (payload.inputTokens || 0).toLocaleString(),
              output: (payload.outputTokens || 0).toLocaleString(),
            })
          : '',
        cache: cache,
      };
    }

    function promptCacheUsage(payload) {
      var parts = [];
      if (payload.cacheReadTokens > 0) {
        parts.push(pluralText(L10N.cacheRead, payload.cacheReadTokens));
      }
      if (payload.cacheWriteTokens > 0) {
        parts.push(pluralText(L10N.cacheWrite, payload.cacheWriteTokens));
      }
      return parts.length ? [L10N.promptCache].concat(parts).join(', ') : '';
    }

    function appendAnswerMeta(row, meta) {
      if (!meta.detail && !meta.cache) {
        var plain = document.createElement('span');
        plain.className = 'message-meta';
        plain.textContent = meta.label;
        row.appendChild(plain);
        return;
      }
      var details = document.createElement('details');
      details.className = 'message-meta';
      var summary = document.createElement('summary');
      summary.textContent = meta.label;
      details.appendChild(summary);
      var body = document.createElement('div');
      body.className = 'message-meta__detail';
      if (meta.detail) {
        var tokensLine = document.createElement('div');
        tokensLine.textContent = meta.detail;
        body.appendChild(tokensLine);
      }
      if (meta.cache) {
        var cacheLine = document.createElement('div');
        cacheLine.className = 'message-cache';
        cacheLine.textContent = meta.cache;
        body.appendChild(cacheLine);
      }
      details.appendChild(body);
      row.appendChild(details);
    }

    /* Focus the panel moves by itself is not a person tabbing: the control is ready for Enter and draws
       no keyboard ring until Tab is used. */
    function placeFocus(control) {
      control.setAttribute('data-placed-focus', '');
      control.addEventListener('blur', function () {
        control.removeAttribute('data-placed-focus');
      }, { once: true });
      control.focus({ preventScroll: true });
    }

    // For a change the person did not just make here: they may be writing in the code
    // editor by now, and focus() from this page would take the keyboard from it.
    function focusUnasked(control) {
      if (control && document.hasFocus()) control.focus({ preventScroll: true });
    }

    function addMessage(role, text, deferScroll) {
      const div = document.createElement('div');
      div.className = 'message ' + role;
      div.textContent = text;
      if (role === 'user' && text) div.setAttribute('data-text', text);
      messagesEl.appendChild(div);
      if (!deferScroll) followTranscriptEnd();
      return div;
    }

    renderControlsSummary();

    function userMessageById(id) {
      if (!id) return null;
      var messages = messagesEl.querySelectorAll('.message.user[data-client-message-id]');
      for (var i = 0; i < messages.length; i++) {
        if (messages[i].getAttribute('data-client-message-id') === id) return messages[i];
      }
      return null;
    }

    function setUserMessageState(id, state) {
      var message = userMessageById(id);
      if (!message) return;
      if (state) message.setAttribute('data-delivery-state', state);
      else message.removeAttribute('data-delivery-state');
    }

    function setBrowseWebEnabled(enabled) {
      browseWebEnabled = Boolean(enabled);
      if (plusMenuBrowse) {
        plusMenuBrowse.setAttribute('aria-checked', String(browseWebEnabled));
      }
      if (browseContextStrip) browseContextStrip.hidden = !browseWebEnabled;
    }

    function setActiveProject(name, paused) {
      var label = typeof name === 'string' ? name.trim() : '';
      var pausedLabel = label !== '' && paused && typeof paused.label === 'string' ? paused.label : '';
      var pausedReason = pausedLabel !== '' && typeof paused.reason === 'string' ? paused.reason : '';
      if (projectContextName) projectContextName.textContent = label;
      if (projectContextPaused) {
        projectContextPaused.textContent = pausedLabel;
        projectContextPaused.hidden = pausedLabel === '';
      }
      if (projectContextPausedReason) projectContextPausedReason.textContent = pausedReason;
      if (projectContextStrip) {
        projectContextStrip.hidden = label === '';
        projectContextStrip.classList.toggle('is-paused', pausedLabel !== '');
        if (pausedReason !== '') projectContextStrip.title = pausedReason;
        else projectContextStrip.removeAttribute('title');
      }
    }

    function showTyping() {
      if (toolCallStack && toolCallStack.isConnected && toolCallStack.dataset.status === 'working') return;
      var existing = document.getElementById('typingIndicator');
      if (existing) {
        messagesEl.appendChild(existing);
        followTranscriptEnd();
        return;
      }
      var div = document.createElement('div');
      div.className = 'typing-indicator';
      div.id = 'typingIndicator';
      div.setAttribute('role', 'status');
      div.setAttribute('aria-label', 'AGI is responding');
      var mark = document.createElement('img');
      mark.className = 'typing-mark';
      mark.alt = '';
      mark.setAttribute('aria-hidden', 'true');
      mark.src = ${JSON.stringify(webview.asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'agi-symbol.png')).toString())};
      div.appendChild(mark);
      messagesEl.appendChild(div);
      followTranscriptEnd();
    }

    function removeTyping() {
      const el = document.getElementById('typingIndicator');
      if (el) el.remove();
    }

    function appendStoppedNote(target, withRetry) {
      var stoppedRow = document.createElement('div');
      stoppedRow.className = 'message-stopped-row';
      var stoppedNote = document.createElement('p');
      stoppedNote.className = 'message-stopped';
      stoppedNote.setAttribute('role', 'status');
      stoppedNote.textContent = 'Response stopped.';
      stoppedRow.appendChild(stoppedNote);
      if (withRetry !== false) {
        var retryStopped = document.createElement('button');
        retryStopped.type = 'button';
        retryStopped.className = 'error-retry';
        retryStopped.textContent = L10N.retry;
        retryStopped.addEventListener('click', function() {
          if (retryStopped.disabled || streaming) return;
          retryStopped.disabled = true;
          vscode.postMessage({ type: 'retryStoppedTurn' });
        });
        stoppedRow.appendChild(retryStopped);
      }
      target.appendChild(stoppedRow);
    }

    const headerTitle = document.getElementById('headerTitle');
    function setHeaderTitle(title) {
      const line = String(title || '').replace(/\\s+/g, ' ').trim();
      headerTitle.textContent = line || 'Chat';
      headerTitle.title = line;
    }

    function renderTranscript(conversation) {
      messagesEl.innerHTML = '';
      activePlanCard = null;
      todoCard = null;
      toolCallStack = null;
      toolCallList = null;
      activityIcon = null;
      activityMeta = null;
      toolCallMap = {};
      progressMap = {};
      currentAssistantEl = null;
      accumulatedContent = '';
      for (var historyIndex = 0; historyIndex < conversation.messages.length; historyIndex++) {
        var historyMessage = conversation.messages[historyIndex];
        if (!historyMessage || (!historyMessage.text.trim() && !historyMessage.stopped)) continue;
        if (historyMessage.role === 'assistant') {
          var assistantHistoryEl = addMessage('assistant', '', true);
          if (historyMessage.turnId) assistantHistoryEl.dataset.savedTurnId = historyMessage.turnId;
          // A turn that narrates between tool steps saves several assistant
          // segments; like a live reply, only its last segment gets the action
          // row, so the earlier ones do not each reserve an empty row.
          var nextHistory = conversation.messages[historyIndex + 1];
          var continuesTurn = Boolean(historyMessage.turnId && nextHistory &&
            nextHistory.role === 'assistant' && nextHistory.turnId === historyMessage.turnId &&
            nextHistory.text && nextHistory.text.trim() &&
            !historyMessage.bookmarked && !historyMessage.rating);
          if (historyMessage.text.trim()) {
            renderAssistantInto(assistantHistoryEl, historyMessage.text || '');
            bindCodeBlockActions(assistantHistoryEl);
          }
          if (historyMessage.text.trim() && !continuesTurn) {
            appendMessageActions(
              assistantHistoryEl,
              historyMessage.text || '',
              null,
              historyMessage.rating,
              historyMessage.index,
              historyMessage.bookmarked
            );
          }
          // Retry resends the last thing asked, so only the final turn can offer it.
          if (historyMessage.stopped) {
            appendStoppedNote(assistantHistoryEl, historyIndex === conversation.messages.length - 1);
          }
        } else if (historyMessage.role === 'user') {
          var userHistoryEl = addMessage('user', historyMessage.text || '', true);
          renderAcceptedContext(userHistoryEl, historyMessage.sentContext || []);
          appendUserActions(userHistoryEl, historyMessage.text || '');
        }
      }
      if (conversation.plan) upsertPlanCard(conversation.plan);
      if (conversation.todos) upsertTodoCard(conversation.todos);
      leaveTodoCardBehind();
      if (conversation.stoppedTurnNotice) {
        const notice = addMessage('system', conversation.stoppedTurnNotice, true);
        notice.id = 'storedTurnNotice';
        notice.setAttribute('role', 'status');
      }
      if (conversation.unfinishedTurn && !streaming) showUnfinishedTurn(conversation.unfinishedTurn);
    }

    function showUnfinishedTurn(presentation) {
      removeUnfinishedTurn();
      addErrorMessage(presentation, true).id = 'unfinishedTurnNotice';
    }

    function removeUnfinishedTurn() {
      document.getElementById('unfinishedTurnNotice')?.remove();
    }

    function composerKeys() {
      return enterBehavior === 'modifier'
        ? { send: MOD_KEY_LABEL + '+Enter', invert: MOD_KEY_LABEL + '+Shift+Enter' }
        : enterBehavior === 'modifierIfMultiline'
          ? { send: 'Enter, or ' + MOD_KEY_LABEL + '+Enter with several lines', invert: MOD_KEY_LABEL + '+Enter' }
          : { send: 'Enter', invert: MOD_KEY_LABEL + '+Enter' };
    }

    function enterNeedsModifier() {
      return enterBehavior === 'modifier' ||
        (enterBehavior === 'modifierIfMultiline' && userInput.value.indexOf('\\n') !== -1);
    }

    // A new turn makes an earlier stopped turn's Retry point at the wrong message.
    function dropStaleRetries() {
      messagesEl.querySelectorAll('.message-stopped-row button').forEach(function(retry) {
        retry.remove();
      });
    }

    function setStreaming(value) {
      streaming = value;
      if (value) {
        dropStaleRetries();
        removeUnfinishedTurn();
      }
      if (value) dropEarlierUndo(null);
      renderPlanDecision();
      if (!value && stopBtn && stopBtn.getAttribute('aria-busy') === 'true') {
        stopBtn.removeAttribute('aria-busy');
        stopBtn.setAttribute('aria-label', 'Stop response');
        showFollowUpStatus('', 'queued', false);
      }
      if (composerCard) composerCard.classList.toggle('is-streaming', value);
      syncSendState();
      syncFollowUpButton();
      syncComposerPlaceholder();
      if (stopBtn) stopBtn.classList.toggle('visible', value);
      userInput.disabled = composerBlocked();
    }

    // While a reply runs the same button queues or steers; while AGI waits on a
    // question it sends the answer.
    function syncFollowUpButton() {
      var value = streaming;
      sendBtn.classList.toggle('follow-up', value);
      if (questionForComposer()) {
        var answerLabel = questionForComposer().question ? L10N.sendAnswer : L10N.denyAndSend;
        if (sendActionLabel) sendActionLabel.textContent = answerLabel;
        sendBtn.setAttribute('aria-label', answerLabel);
        sendBtn.setAttribute('title', answerLabel);
        return;
      }
      var actionLabel = followUpBehavior === 'steer' ? 'Steer' : 'Queue';
      var keys = composerKeys();
      if (sendActionLabel) sendActionLabel.textContent = value ? actionLabel : '';
      sendBtn.setAttribute('aria-label', value ? actionLabel + ' follow-up' : 'Send');
      sendBtn.setAttribute(
        'title',
        value
          ? actionLabel + ' follow-up (' + keys.send + '), ' + (followUpBehavior === 'steer' ? 'Queue' : 'Steer') + ' once (' + keys.invert + ')'
          : 'Send (' + keys.send + ')'
      );
    }

    function focusComposer() {
      if (userInput.disabled) return;
      userInput.setAttribute('data-pointer-focus', '');
      userInput.focus({ preventScroll: true });
    }

    function restingPlaceholder() {
      if (streaming) return followUpBehavior === 'steer' ? L10N.steerHint : L10N.queueHint;
      return messagesEl.querySelector('.message.assistant') ? L10N.followUpHint : L10N.composerPlaceholder;
    }

    function syncComposerPlaceholder() {
      var waiting = questionForComposer();
      userInput.placeholder = runtimeBlock === 'workspace-required'
        ? 'Open a workspace to start chatting'
        : runtimeBlock === 'workspace-untrusted'
          ? 'Trust this workspace to start chatting'
          : runtimeBlock === 'unavailable'
            ? 'Set up the developer runtime to start chatting'
            : runtimeBlock === 'probing'
              ? 'Checking the developer runtime…'
              : waiting
                ? waiting.question ? L10N.typeAnswer : L10N.typeInstead
                : restingPlaceholder();
      userInput.setAttribute('aria-label', userInput.placeholder);
    }

    function showFollowUpStatus(message, kind, sticky) {
      if (!followUpStatus) return;
      window.clearTimeout(followUpStatusTimer);
      followUpStatus.textContent = message || '';
      followUpStatus.classList.toggle('visible', Boolean(message));
      followUpStatus.classList.toggle('error', kind === 'error');
      if (message && !sticky) {
        followUpStatusTimer = window.setTimeout(function() {
          followUpStatus.textContent = '';
          followUpStatus.classList.remove('visible', 'error');
        }, 2600);
      }
    }

    function autoResize() {
      userInput.style.height = 'auto';
      userInput.style.height = Math.min(userInput.scrollHeight, 140) + 'px';
    }
    window.addEventListener('resize', autoResize);

    var MODE_OPTIONS = ${serializeForInlineScript(developerModeOptions())};
    var activeEffortLevels = null;
    var EFFORT_OPTIONS = ${serializeForInlineScript(DEVELOPER_EFFORT_OPTIONS)};

    function closeControlsPopover() {
      if (!controlsPopoverEl) return;
      controlsPopoverEl.classList.remove('open');
      if (controlsSummary) controlsSummary.setAttribute('aria-expanded', 'false');
    }

    function appendControlsGroup(title, description, options, current, messageType, key) {
      var group = document.createElement('div');
      group.className = 'model-popover__group';
      var groupTitle = document.createElement('div');
      groupTitle.className = 'model-popover__group-title';
      groupTitle.textContent = title;
      group.appendChild(groupTitle);
      if (description) {
        var groupDescription = document.createElement('div');
        groupDescription.className = 'model-popover__group-description';
        groupDescription.textContent = description;
        group.appendChild(groupDescription);
      }
      controlsPopoverEl.appendChild(group);

      for (var i = 0; i < options.length; i++) {
        var choice = options[i];
        var active = choice.value === current;
        var option = document.createElement('button');
        option.type = 'button';
        option.className = 'model-popover__option' + (active ? ' is-active' : '');
        option.setAttribute('role', 'menuitemradio');
        option.setAttribute('aria-checked', String(active));
        option.disabled = choice.disabled === true;
        option.dataset.controlValue = choice.value;
        option.dataset.controlMessage = messageType;
        option.dataset.controlKey = key;

        if (choice.icon) {
          option.classList.add('model-popover__option--icon');
          var optionIcon = document.createElement('span');
          optionIcon.className = 'model-popover__icon codicon codicon-' + choice.icon;
          optionIcon.setAttribute('aria-hidden', 'true');
          option.appendChild(optionIcon);
        }
        var label = document.createElement('span');
        label.className = 'model-popover__label';
        label.textContent = choice.label;
        option.appendChild(label);

        var description2 = document.createElement('span');
        description2.className = 'model-popover__description';
        description2.textContent = choice.description;
        option.appendChild(description2);
        if (choice.detail) {
          option.title = choice.detail;
          option.setAttribute('aria-description', choice.detail);
        }

        option.addEventListener('click', function(event) {
          var target = event.currentTarget;
          var payload = {};
          payload[target.dataset.controlKey] = target.dataset.controlValue;
          if (target.dataset.controlMessage === 'setMode' && payload.mode === 'edit-automatically') {
            payload.mode = 'auto';
            payload.editAutomatically = true;
          }
          // The host re-checks consent and echoes the value it accepted, so the
          // menu never paints a selection the host refused.
          closeControlsPopover();
          if (controlsSummary) controlsSummary.focus();
          vscode.postMessage({ type: target.dataset.controlMessage, payload: payload });
        });

        controlsPopoverEl.appendChild(option);
      }
    }

    function closeMenusExcept(kept) {
      if (plusMenu && kept !== plusMenu) {
        plusMenu.classList.remove('open');
        if (plusBtn) plusBtn.setAttribute('aria-expanded', 'false');
      }
      if (kept !== modelPopoverEl) closeModelPopover();
      if (kept !== controlsPopoverEl) closeControlsPopover();
      if (kept !== slashMenu) closeSlashMenu();
      if (kept !== actionsMenu) closeActionsMenu();
      if (mentionDropdown.classList.contains('visible')) hideMentionDropdown();
      var waiting = frontApproval();
      if (waiting && kept !== waiting.menu) closeApprovalMenu(waiting);
    }

    function fitMenu(menu) {
      var top = menu.parentElement.getBoundingClientRect().top;
      menu.style.setProperty('--menu-room', Math.max(0, top - 12) + 'px');
    }

    window.addEventListener('resize', function() {
      [plusMenu, modelPopoverEl, controlsPopoverEl].forEach(function(menu) {
        if (menu && menu.classList.contains('open')) fitMenu(menu);
      });
    });

    function openControlsPopover() {
      if (!controlsPopoverEl) return;
      fitMenu(controlsPopoverEl);
      controlsPopoverEl.innerHTML = '';
      var modeOptions = MODE_OPTIONS.map(function(option) {
        if (option.value === 'auto' && settingsRequireShellApproval) {
          return Object.assign({}, option, {
            disabled: true,
            description: 'Require Shell Approval is enabled in your user settings.'
          });
        }
        return option;
      });
      appendControlsGroup(
        'Mode', '', modeOptions,
        activeMode === 'auto' && activeEditAutomatically ? 'edit-automatically' : activeMode,
        'setMode', 'mode'
      );
      controlsPopoverEl.classList.add('open');
      if (controlsSummary) controlsSummary.setAttribute('aria-expanded', 'true');
      focusMenuItem(controlsPopoverEl, 0);
    }

    function closeModelPopover() {
      if (!modelPopoverEl) return;
      modelPopoverEl.classList.remove('open');
      if (modelPill) modelPill.setAttribute('aria-expanded', 'false');
    }

    function openModelLoading() {
      if (!modelPopoverEl) return;
      modelPopoverEl.innerHTML = '';
      var loading = document.createElement('div');
      loading.className = 'model-popover__empty';
      loading.setAttribute('role', 'status');
      loading.textContent = 'Checking available models…';
      modelPopoverEl.appendChild(loading);
      modelPopoverEl.classList.add('open');
      if (modelPill) modelPill.setAttribute('aria-expanded', 'true');
    }

    var MODEL_FILTER_IDS = ${serializeForInlineScript(MODEL_PICKER_FILTER_IDS)};
    var MODEL_FILTER_LABELS = ${serializeForInlineScript(MODEL_PICKER_FILTER_LABEL)};
    var SVG_NS = 'http://www.w3.org/2000/svg';
    // AGI Mobile's picker without its title and Close, since it hangs from the model button: search,
    // Filters, Auto, the models on this device, one row per provider that opens to its other
    // models, and the reasoning effort of the chosen model.
    var modelSheet = null;

    function fallbackModelGroups() {
      var models = [];
      if (modelSelect) {
        var options = modelSelect.querySelectorAll('option');
        for (var i = 0; i < options.length; i++) {
          if (options[i].disabled) continue;
          models.push({
            id: options[i].value,
            label: options[i].textContent || options[i].value,
            description: ''
          });
        }
      }
      return models.length > 0 ? [{
        kind: 'models',
        label: 'Availability resolving',
        description: 'The host validates routing before selection',
        boundary: 'unavailable',
        models: models
      }] : [];
    }

    function sheetIcon(pathData, className) {
      var svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 24');
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('class', className);
      var path = document.createElementNS(SVG_NS, 'path');
      path.setAttribute('d', pathData);
      svg.appendChild(path);
      return svg;
    }

    var CHEVRON_DOWN_PATH = 'M6 9l6 6 6-6';
    var CHEVRON_UP_PATH = 'M6 15l6-6 6 6';
    var CHECK_PATH = 'M5 12l5 5 9-10';
    var SEARCH_PATH = 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4';

    function providerMark(model) {
      if (model.mark) return sheetIcon(model.mark, 'model-sheet__mark');
      return codiconMark('');
    }

    function codiconMark(name) {
      var mark = document.createElement('span');
      mark.className = 'model-sheet__mark' + (name ? ' codicon codicon-' + name : '');
      mark.setAttribute('aria-hidden', 'true');
      return mark;
    }

    function ownMark() {
      var mark = document.querySelector('.brand-mark img').cloneNode(false);
      mark.className = 'model-sheet__mark';
      mark.setAttribute('aria-hidden', 'true');
      return mark;
    }

    function modelSheetRow(model, nested) {
      var active = modelSheet.selectedIds.indexOf(model.id) !== -1;
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'model-sheet__row' + (nested ? ' model-sheet__row--nested' : '') + (active ? ' is-active' : '');
      row.setAttribute('role', 'menuitemradio');
      row.setAttribute('aria-checked', String(active));
      row.dataset.modelId = model.id;
      row.disabled = Boolean(model.disabled);
      if (model.disabled) row.setAttribute('aria-disabled', 'true');
      if (model.kind === 'auto') {
        row.appendChild(ownMark());
      } else {
        row.appendChild(model.kind === 'local' ? codiconMark('device-desktop') : providerMark(model));
      }
      var text = document.createElement('span');
      text.className = 'model-sheet__text';
      var label = document.createElement('span');
      label.className = 'model-sheet__label';
      label.textContent = model.label || model.id;
      text.appendChild(label);
      var note = model.disabled && model.lockNote ? model.lockNote : model.description;
      if (note) {
        var description = document.createElement('span');
        description.className = 'model-sheet__description';
        description.textContent = note;
        text.appendChild(description);
      }
      row.appendChild(text);
      if (active) row.appendChild(sheetIcon(CHECK_PATH, 'model-sheet__check'));
      row.addEventListener('click', function(event) {
        var target = event.currentTarget;
        if (target.disabled) return;
        var modelId = target.dataset ? target.dataset.modelId : '';
        if (!modelId) return;
        // The privileged host re-checks tier/provider reachability. Keep the last confirmed pill
        // until its canonical model event lands; otherwise a rejected selection is displayed as active.
        closeModelPopover();
        if (modelPill) modelPill.focus();
        vscode.postMessage({ type: 'selectModel', payload: { modelId: modelId } });
      });
      return row;
    }

    function sheetSection(title, description) {
      var section = document.createElement('div');
      section.className = 'model-sheet__section';
      var heading = document.createElement('span');
      heading.className = 'model-sheet__section-title';
      heading.textContent = title;
      heading.dir = 'auto';
      section.appendChild(heading);
      if (description) {
        var detail = document.createElement('span');
        detail.className = 'model-sheet__section-description';
        detail.textContent = description;
        section.appendChild(detail);
      }
      return section;
    }

    function sheetCard() {
      var card = document.createElement('div');
      card.className = 'model-sheet__card';
      return card;
    }

    function modelMatchesSheet(model) {
      var query = modelSheet.query.trim().toLowerCase();
      if (query && (model.label || model.id).toLowerCase().indexOf(query) === -1 &&
          (model.providerLabel || '').toLowerCase().indexOf(query) === -1) {
        return false;
      }
      for (var i = 0; i < modelSheet.filters.length; i++) {
        if (!model.filters || model.filters.indexOf(modelSheet.filters[i]) === -1) return false;
      }
      return true;
    }

    function providerLines(models) {
      var lines = [];
      var byKey = {};
      models.forEach(function(model) {
        var key = model.providerKey || model.providerLabel || 'models';
        if (!byKey[key]) {
          byKey[key] = { key: key, label: model.providerLabel || model.label, models: [] };
          lines.push(byKey[key]);
        }
        byKey[key].models.push(model);
      });
      return lines.map(function(line) {
        var lead = line.models.find(function(model) { return modelSheet.selectedIds.indexOf(model.id) !== -1; }) ||
          line.models.find(function(model) { return !model.disabled; }) ||
          line.models[0];
        return {
          key: line.key,
          label: line.label,
          lead: lead,
          others: line.models.filter(function(model) { return model !== lead; })
        };
      });
    }

    function renderModelSheetList() {
      var list = modelSheet.list;
      list.innerHTML = '';
      var filtering = modelSheet.query.trim() !== '' || modelSheet.filters.length > 0;

      if (filtering) {
        var matches = modelSheet.models.filter(modelMatchesSheet);
        if (matches.length === 0) {
          var none = document.createElement('div');
          none.className = 'model-popover__empty';
          none.setAttribute('role', 'status');
          none.textContent = 'No models match';
          list.appendChild(none);
          return;
        }
        var found = sheetCard();
        matches.forEach(function(model) { found.appendChild(modelSheetRow(model, false)); });
        list.appendChild(found);
        return;
      }

      if (modelSheet.auto) {
        var autoCard = sheetCard();
        autoCard.appendChild(modelSheetRow(modelSheet.auto, false));
        list.appendChild(autoCard);
      }

      modelSheet.localGroups.forEach(function(group) {
        list.appendChild(sheetSection(group.label, group.description));
        var localCard = sheetCard();
        group.models.forEach(function(model) {
          localCard.appendChild(modelSheetRow(Object.assign({ kind: 'local' }, model), false));
        });
        list.appendChild(localCard);
      });

      // Where a prompt goes stays visible: one heading per trust boundary, then its providers.
      modelSheet.boundaries.forEach(function(boundary) {
        list.appendChild(sheetSection(boundary.title, boundary.description));
        var card = sheetCard();
        providerLines(boundary.models).forEach(function(line) {
          var wrap = document.createElement('div');
          wrap.className = 'model-sheet__line';
          var head = document.createElement('div');
          head.className = 'model-sheet__line-head';
          head.appendChild(modelSheetRow(line.lead, false));
          var open = modelSheet.openProvider === boundary.title + '|' + line.key;
          if (line.others.length > 0) {
            var more = document.createElement('button');
            more.type = 'button';
            more.className = 'model-sheet__more';
            more.setAttribute('role', 'menuitem');
            more.setAttribute('aria-expanded', String(open));
            // Say how many models the collapsed provider row holds back.
            var moreLabel = pluralText(open ? L10N.modelSheetHideMore : L10N.modelSheetShowMore,
              line.others.length, { provider: line.label });
            more.setAttribute('aria-label', moreLabel);
            more.title = moreLabel;
            more.dataset.focusKey = 'more|' + boundary.title + '|' + line.key;
            more.appendChild(sheetIcon(open ? CHEVRON_UP_PATH : CHEVRON_DOWN_PATH, 'model-sheet__chevron'));
            more.addEventListener('click', function() {
              var id = boundary.title + '|' + line.key;
              modelSheet.openProvider = modelSheet.openProvider === id ? null : id;
              renderModelSheetList();
              refocusSheet('more|' + id);
            });
            head.appendChild(more);
          }
          wrap.appendChild(head);
          if (open) {
            line.others.forEach(function(model) { wrap.appendChild(modelSheetRow(model, true)); });
          }
          card.appendChild(wrap);
        });
        list.appendChild(card);
      });
    }

    function refocusSheet(focusKey) {
      var target = modelPopoverEl.querySelector('[data-focus-key="' + focusKey + '"]');
      if (!target) return;
      var items = menuItemsOf(modelPopoverEl);
      var index = items.indexOf(target);
      if (index >= 0) focusMenuItem(modelPopoverEl, index);
      else target.focus();
    }

    function filterSummary() {
      return modelSheet.filters.length === 0
        ? 'All models'
        : modelSheet.filters.map(function(id) { return MODEL_FILTER_LABELS[id]; }).join(', ');
    }

    function renderModelSheetFilters() {
      var holder = modelSheet.filtersHolder;
      holder.innerHTML = '';
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'model-sheet__option';
      row.setAttribute('role', 'menuitem');
      row.setAttribute('aria-expanded', String(modelSheet.filtersOpen));
      row.setAttribute('aria-label', 'Filters, ' + filterSummary());
      row.dataset.focusKey = 'filters';
      var name = document.createElement('span');
      name.className = 'model-sheet__option-label';
      name.textContent = 'Filters';
      var value = document.createElement('span');
      value.className = 'model-sheet__option-value';
      value.textContent = filterSummary();
      row.appendChild(name);
      row.appendChild(value);
      row.appendChild(sheetIcon(modelSheet.filtersOpen ? CHEVRON_UP_PATH : CHEVRON_DOWN_PATH, 'model-sheet__chevron'));
      row.addEventListener('click', function() {
        modelSheet.filtersOpen = !modelSheet.filtersOpen;
        renderModelSheetFilters();
        refocusSheet('filters');
      });
      holder.appendChild(row);
      if (!modelSheet.filtersOpen) return;
      var chips = document.createElement('div');
      chips.className = 'model-sheet__chips';
      chips.setAttribute('role', 'group');
      chips.setAttribute('aria-label', 'Filters');
      MODEL_FILTER_IDS.forEach(function(id) {
        var on = modelSheet.filters.indexOf(id) !== -1;
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'model-sheet__chip' + (on ? ' is-on' : '');
        chip.setAttribute('role', 'menuitemcheckbox');
        chip.setAttribute('aria-checked', String(on));
        chip.setAttribute('aria-label', MODEL_FILTER_LABELS[id] + ' models only');
        chip.dataset.focusKey = 'chip|' + id;
        chip.textContent = MODEL_FILTER_LABELS[id];
        chip.addEventListener('click', function() {
          modelSheet.filters = on
            ? modelSheet.filters.filter(function(each) { return each !== id; })
            : modelSheet.filters.concat([id]);
          renderModelSheetFilters();
          renderModelSheetList();
          refocusSheet('chip|' + id);
        });
        chips.appendChild(chip);
      });
      holder.appendChild(chips);
    }

    // A refresh re-renders an open sheet in place (the local runtime finished
    // listing its models): the query, filters, open provider, scroll and the
    // focused row survive, so the list does not jump under the user.
    function appendEffortChoices() {
      var offered = activeSupportsEffort
        ? EFFORT_OPTIONS.filter(function(option) {
            return !activeEffortLevels || activeEffortLevels.indexOf(option.value) !== -1;
          })
        : [];
      if (offered.length < 2) return;
      var box = document.createElement('div');
      box.className = 'model-sheet__effort';
      var title = document.createElement('span');
      title.id = 'effortChoicesTitle';
      title.className = 'model-sheet__effort-title';
      title.textContent = L10N.reasoningEffort;
      title.dir = 'auto';
      var row = document.createElement('div');
      row.className = 'model-sheet__levels';
      row.setAttribute('role', 'radiogroup');
      row.setAttribute('aria-labelledby', title.id);
      offered.forEach(function(option) {
        var level = document.createElement('button');
        level.type = 'button';
        level.className = 'model-sheet__level';
        level.setAttribute('role', 'radio');
        level.dataset.effort = option.value;
        level.textContent = shownEffort(option.value);
        level.title = option.description;
        // The host checks the level and echoes the one it took, so nothing is marked before that.
        level.addEventListener('click', function() {
          vscode.postMessage({ type: 'setEffort', payload: { effort: option.value } });
        });
        row.appendChild(level);
      });
      row.addEventListener('keydown', function(event) {
        var step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
        if (step === 0) return;
        event.preventDefault();
        event.stopPropagation();
        var levels = Array.from(row.children);
        var next = levels[(levels.indexOf(document.activeElement) + step + levels.length) % levels.length];
        next.focus();
        next.click();
      });
      box.append(title, row);
      modelPopoverEl.appendChild(box);
      syncEffortChoices();
    }

    function syncEffortChoices() {
      if (!modelPopoverEl) return;
      var levels = Array.from(modelPopoverEl.querySelectorAll('.model-sheet__level'));
      var chosen = levels.some(function(level) { return level.dataset.effort === activeEffort; });
      levels.forEach(function(level, index) {
        var on = level.dataset.effort === activeEffort;
        level.setAttribute('aria-checked', String(on));
        level.tabIndex = on || (!chosen && index === 0) ? 0 : -1;
      });
    }

    function openModelPopover(groups, currentModel, refresh) {
      if (!modelPopoverEl) return;
      var safeGroups = Array.isArray(groups) && groups.length > 0 ? groups : fallbackModelGroups();
      var previous = refresh && modelSheet ? modelSheet : null;
      var keepScroll = previous ? previous.list.scrollTop : 0;
      var focusedEl = previous && modelPopoverEl.contains(document.activeElement) ? document.activeElement : null;
      var keepFocus = !focusedEl
        ? null
        : focusedEl.tagName === 'INPUT'
          ? { search: true, start: focusedEl.selectionStart, end: focusedEl.selectionEnd }
          : focusedEl.dataset && focusedEl.dataset.modelId
            ? { modelId: focusedEl.dataset.modelId }
            : focusedEl.dataset && focusedEl.dataset.focusKey
              ? { focusKey: focusedEl.dataset.focusKey }
              : focusedEl.dataset && focusedEl.dataset.effort
                ? { effort: focusedEl.dataset.effort }
                : null;
      modelPopoverEl.innerHTML = '';

      var autoGroup = safeGroups.find(function(group) { return group && group.kind === 'auto'; });
      var autoModels = autoGroup && Array.isArray(autoGroup.models) ? autoGroup.models : [];
      var autoRow = autoModels.find(function(model) { return model.id === 'auto'; }) || autoModels[0] || null;
      var autoIds = autoModels.map(function(model) { return model.id; });
      var boundaryTitles = { cloud: 'Managed Cloud', byok: 'Your providers', unavailable: 'Unavailable' };
      var boundaries = [];
      var models = [];
      safeGroups.forEach(function(group) {
        if (!group || group.kind === 'auto' || group.kind === 'local' || !Array.isArray(group.models)) return;
        var title = boundaryTitles[group.boundary] || group.label || 'Models';
        var boundary = boundaries.find(function(each) { return each.title === title; });
        if (!boundary) {
          boundary = { title: title, description: group.description, models: [] };
          boundaries.push(boundary);
        }
        group.models.forEach(function(model) {
          if (!model || !model.id) return;
          var entry = Object.assign({ lockNote: group.label }, model);
          boundary.models.push(entry);
          models.push(entry);
        });
      });

      modelSheet = {
        query: previous ? previous.query : '',
        filters: previous ? previous.filters : [],
        filtersOpen: previous ? previous.filtersOpen : false,
        openProvider: previous ? previous.openProvider : null,
        // Auto's saved routing choices all show as the one Auto row.
        selectedIds: autoIds.indexOf(currentModel) !== -1 ? [autoRow ? autoRow.id : currentModel] : [currentModel],
        auto: autoRow ? Object.assign({}, autoRow, { kind: 'auto', label: autoRow.label || 'Auto' }) : null,
        localGroups: safeGroups.filter(function(group) {
          return group && group.kind === 'local' && Array.isArray(group.models) && group.models.length > 0;
        }),
        boundaries: boundaries.filter(function(boundary) { return boundary.models.length > 0; }),
        models: models,
        list: null,
        filtersHolder: null
      };

      var search = document.createElement('label');
      search.className = 'model-sheet__search';
      search.appendChild(sheetIcon(SEARCH_PATH, 'model-sheet__chevron'));
      var input = document.createElement('input');
      input.type = 'search';
      input.placeholder = 'Search models';
      input.setAttribute('aria-label', 'Search models');
      input.setAttribute('autocomplete', 'off');
      input.spellcheck = false;
      input.dataset.modelSearch = '';
      input.value = modelSheet.query;
      input.addEventListener('input', function() {
        modelSheet.query = input.value;
        renderModelSheetList();
      });
      search.appendChild(input);
      modelPopoverEl.appendChild(search);

      var filtersCard = sheetCard();
      // The Filters row is a menuitem, so its container is a menu (axe aria-required-parent).
      filtersCard.setAttribute('role', 'menu');
      filtersCard.setAttribute('aria-label', L10N.modelSheetFilters);
      modelSheet.filtersHolder = filtersCard;
      modelPopoverEl.appendChild(filtersCard);
      renderModelSheetFilters();

      var list = document.createElement('div');
      list.className = 'model-sheet__list';
      // The sheet is a non-modal dialog holding a search field and a menu of
      // models; a role=menu container cannot hold the search field or Close.
      list.setAttribute('role', 'menu');
      list.setAttribute('aria-label', L10N.modelSheetList);
      modelSheet.list = list;
      modelPopoverEl.appendChild(list);
      renderModelSheetList();
      appendEffortChoices();

      if (models.length === 0 && !autoRow && modelSheet.localGroups.length === 0) {
        var empty = document.createElement('div');
        empty.className = 'model-popover__empty';
        empty.textContent = 'No models available';
        list.appendChild(empty);
      }

      fitMenu(modelPopoverEl);
      modelPopoverEl.classList.add('open');
      if (modelPill) modelPill.setAttribute('aria-expanded', 'true');
      // The sheet opens at its top with keyboard focus in search. The checked model keeps its
      // check and is the list's one tabbable row; ArrowDown from search enters
      // the list.
      var options = menuItemsOf(modelPopoverEl);
      var activeIndex = options.findIndex(function (option) {
        return option.getAttribute('aria-checked') === 'true' && option.getAttribute('role') === 'menuitemradio';
      });
      options.forEach(function (option, i) {
        option.setAttribute('tabindex', i === (activeIndex >= 0 ? activeIndex : 0) ? '0' : '-1');
      });
      if (previous) {
        modelSheet.list.scrollTop = keepScroll;
        if (keepFocus && keepFocus.search) {
          input.focus({ preventScroll: true });
          input.setSelectionRange(keepFocus.start, keepFocus.end);
        } else if (keepFocus) {
          var again = keepFocus.modelId
            ? modelPopoverEl.querySelector('[data-model-id="' + CSS.escape(keepFocus.modelId) + '"]')
            : keepFocus.effort
              ? Array.from(modelPopoverEl.querySelectorAll('.model-sheet__level')).find(function(level) {
                  return level.dataset.effort === keepFocus.effort;
                })
              : modelPopoverEl.querySelector('[data-focus-key="' + CSS.escape(keepFocus.focusKey) + '"]');
          if (again) focusUnasked(again);
        }
        return;
      }
      modelPopoverEl.scrollTop = 0;
      input.focus({ preventScroll: true });
    }

    // ── Markdown rendering, delegated to window.agiRender ────────────────
    // The bundled out/webview/render.js defines window.agiRender(text) via
    // markdown-it + DOMPurify. If for any reason it failed to load, fall
    // back to plain text (no markdown), never raw innerHTML of LLM output.
    // Audit PR-2A (F-02, F-10).
    function renderAssistant(text) {
      if (typeof window.agiRender === 'function') {
        return window.agiRender(text);
      }
      // Fallback: escape + preserve newlines. No markdown formatting.
      return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/\\n/g, '<br>');
    }

    function renderAssistantInto(el, text) {
      el.innerHTML = renderAssistant(text);
    }

    // Path references inside rendered output are spans, not anchors, because
    // the sanitizer only allows http/mailto hrefs. One delegated listener
    // covers every message without rebinding as transcripts grow.
    function postPathReference(el) {
      var path = el.getAttribute('data-path');
      if (!path) return;
      var payload = { path: path };
      var line = parseInt(el.getAttribute('data-line') || '', 10);
      if (line > 0) payload.line = line;
      var column = parseInt(el.getAttribute('data-column') || '', 10);
      if (column > 0) payload.column = column;
      vscode.postMessage({ type: 'openPathReference', payload: payload });
    }

    document.addEventListener('click', function(ev) {
      if (!controlsPopoverEl || !controlsPopoverEl.classList.contains('open')) return;
      var node = ev.target;
      if (node && node.closest && (node.closest('#controlsPopover') || node.closest('#controlsSummary'))) return;
      closeControlsPopover();
    });

    document.addEventListener('click', function(ev) {
      var target = ev.target;
      var link = target && target.closest ? target.closest('.path-link') : null;
      if (!link) return;
      ev.preventDefault();
      postPathReference(link);
    });

    document.addEventListener('keydown', function(ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      var target = ev.target;
      var link = target && target.closest ? target.closest('.path-link') : null;
      if (!link) return;
      ev.preventDefault();
      postPathReference(link);
    });

    // Attach code-action handlers after sanitized HTML is in the DOM. A
    // WeakSet prevents duplicate listeners without adding data attributes to
    // model-rendered content.
    var boundCodeActionButtons = new WeakSet();
    var pendingApplyButton = null;

    function settleApplyButton(label, title) {
      var button = pendingApplyButton;
      pendingApplyButton = null;
      if (!button) return;
      button.disabled = false;
      button.textContent = label;
      button.title = title || '';
      setTimeout(function() {
        if (button.textContent === label) {
          button.textContent = 'Apply';
          button.title = '';
        }
      }, 2000);
    }

    function getCodeBlock(button) {
      var wrapper = button && button.closest ? button.closest('.code-block-wrapper') : null;
      return wrapper ? wrapper.querySelector('pre code') : null;
    }

    function getCodeLanguage(codeEl) {
      if (!codeEl || !codeEl.classList) return '';
      for (var i = 0; i < codeEl.classList.length; i++) {
        var className = codeEl.classList.item(i) || '';
        if (className.indexOf('language-') === 0) {
          return className.slice('language-'.length);
        }
      }
      return '';
    }

    function bindCodeBlockActions(rootEl) {
      if (!rootEl) return;
      var btns = rootEl.querySelectorAll('.copy-btn, .apply-btn, .explain-btn');
      for (var i = 0; i < btns.length; i++) {
        var btn = btns[i];
        if (boundCodeActionButtons.has(btn)) continue;
        boundCodeActionButtons.add(btn);
        btn.addEventListener('click', function(ev) {
          var b = ev.currentTarget;
          var codeEl = getCodeBlock(b);
          if (!codeEl) return;
          var text = codeEl.textContent || '';
          if (b.classList.contains('explain-btn')) {
            var language = getCodeLanguage(codeEl) || '';
            var fenced = '\\u0060\\u0060\\u0060' + language + '\\n' + text + '\\n' + '\\u0060\\u0060\\u0060';
            sendMessage(undefined, 'Explain this code:\\n\\n' + fenced, [], [fenced]);
            return;
          }
          if (b.classList.contains('apply-btn')) {
            if (pendingApplyButton && pendingApplyButton !== b) {
              settleApplyButton(L10N.failed, L10N.newerDiffReplaced);
            }
            pendingApplyButton = b;
            b.disabled = true;
            b.textContent = L10N.applyOpening;
            // Code blocks applied from one reply form one batch on the host, so
            // the editor can offer Accept or Reject for the whole reply.
            var replyEl = b.closest('.message');
            var replyRow = replyEl ? replyEl.querySelector(':scope > .message-actions[data-answer-key]') : null;
            var replyKey = replyRow ? replyRow.dataset.answerKey : '';
            var diffPayload = { code: text, language: getCodeLanguage(codeEl) };
            if (replyKey && replyKey.length <= 200) diffPayload.replyKey = replyKey;
            vscode.postMessage({ type: 'proposeDiff', payload: diffPayload });
            return;
          }
          if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
            b.textContent = L10N.failed;
            setTimeout(function() { b.textContent = 'Copy'; }, 1500);
            return;
          }
          navigator.clipboard.writeText(text).then(function() {
            b.textContent = 'Copied!';
            setTimeout(function() { b.textContent = 'Copy'; }, 1500);
          }).catch(function() {
            b.textContent = L10N.failed;
            setTimeout(function() { b.textContent = 'Copy'; }, 1500);
          });
        });
      }
      if (typeof window.agiBindSurfaces === 'function') {
        window.agiBindSurfaces(rootEl, {
          onFollowUp: function(text) {
            sendMessage(undefined, text, [], [text]);
          },
          copy: function(text) {
            if (!navigator.clipboard || typeof navigator.clipboard.writeText !== 'function') {
              return Promise.reject(new Error('clipboard unavailable'));
            }
            return navigator.clipboard.writeText(text);
          },
          copyLabels: { copied: L10N.copied, failed: L10N.copyFailed }
        });
      }
    }

    // ── Send ──────────────────────────────────────────────────────────────────
    var sendingClientMessageId = null;

    function settleSending(state) {
      if (!sendingClientMessageId) return;
      setUserMessageState(sendingClientMessageId, state || '');
      sendingClientMessageId = null;
    }

    function sentContextEntries() {
      var entries = [];
      var strips = [attachmentStrip, editorContextStrip];
      for (var s = 0; s < strips.length; s++) {
        if (!strips[s]) continue;
        var chips = strips[s].querySelectorAll('.attachment-chip:not(.failed)');
        for (var c = 0; c < chips.length; c++) {
          var chipName = chips[c].querySelector('.attachment-chip__name');
          var chipIcon = chips[c].querySelector('.codicon');
          if (!chipName || !chipName.textContent) continue;
          entries.push({
            label: chipName.textContent,
            icon: chipIcon ? chipIcon.className : 'codicon codicon-file-media',
          });
        }
      }
      if (browseWebEnabled) entries.push({ label: 'Browse the web', icon: 'codicon codicon-globe' });
      return entries;
    }

    function appendQueuedControls(messageEl, clientMessageId, text, added) {
      var row = document.createElement('div');
      row.className = 'message-actions message-actions--queued';
      var edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'message-action';
      edit.title = 'Edit';
      edit.setAttribute('aria-label', 'Edit this queued message');
      var editIcon = document.createElement('span');
      editIcon.className = 'codicon codicon-edit';
      editIcon.setAttribute('aria-hidden', 'true');
      edit.appendChild(editIcon);
      var cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'message-action';
      cancel.title = 'Cancel';
      cancel.setAttribute('aria-label', 'Cancel this queued message');
      var cancelIcon = document.createElement('span');
      cancelIcon.className = 'codicon codicon-close';
      cancelIcon.setAttribute('aria-hidden', 'true');
      cancel.appendChild(cancelIcon);
      edit.addEventListener('click', function () {
        if (userInput.value.trim() !== '') {
          edit.title = 'Send or clear what you are typing first, then edit this message.';
          edit.setAttribute('aria-label', edit.title);
          userInput.focus();
          return;
        }
        vscode.postMessage({ type: 'cancelQueuedMessage', payload: { clientMessageId: clientMessageId } });
        prefillComposer(text, added);
      });
      cancel.addEventListener('click', function () {
        vscode.postMessage({ type: 'cancelQueuedMessage', payload: { clientMessageId: clientMessageId } });
      });
      row.appendChild(edit);
      row.appendChild(cancel);
      messageEl.appendChild(row);
    }

    function removeQueuedControls(clientMessageId) {
      var message = userMessageById(clientMessageId);
      var row = message && message.querySelector('.message-actions--queued');
      if (row) row.remove();
    }

    function appendSentContext(messageEl) {
      var entries = sentContextEntries();
      if (entries.length === 0) return;
      var row = document.createElement('div');
      row.className = 'message-attachments';
      row.setAttribute('aria-label', 'Sent with ' + entries.map(function (e) { return e.label; }).join(', '));
      for (var i = 0; i < entries.length; i++) {
        var item = document.createElement('span');
        item.className = 'message-attachment';
        var icon = document.createElement('span');
        icon.className = entries[i].icon;
        icon.setAttribute('aria-hidden', 'true');
        var label = document.createElement('span');
        label.textContent = entries[i].label;
        item.appendChild(icon);
        item.appendChild(label);
        row.appendChild(item);
      }
      messageEl.appendChild(row);
    }

    function renderAcceptedContext(messageEl, entries) {
      messageEl.querySelector('.message-attachments, .sent-context')?.remove();
      if (entries.length === 0) return;
      const details = document.createElement('details');
      details.className = 'sent-context';
      const label = document.createElement('summary');
      label.textContent = 'Context (' + entries.length + ')';
      const list = document.createElement('ul');
      const unavailable = {
        'active-file': 'Included as a workspace file reference.',
        image: 'Image attachment.',
        web: 'Web search requested.',
      };
      entries.forEach(function(entry) {
        const item = document.createElement('li');
        const name = document.createElement('div');
        name.textContent = entry.label;
        item.appendChild(name);
        if (entry.text === undefined) {
          const note = document.createElement('span');
          note.textContent = unavailable[entry.kind] || 'Preview unavailable for this message.';
          item.appendChild(note);
        } else {
          const preview = document.createElement('pre');
          preview.className = 'tool-call__code';
          preview.tabIndex = 0;
          preview.textContent = entry.text;
          item.appendChild(preview);
          if (entry.truncated) {
            const notice = document.createElement('span');
            notice.textContent = 'Preview shortened.';
            item.appendChild(notice);
          }
        }
        list.appendChild(item);
      });
      details.append(label, list);
      messageEl.appendChild(details);
    }

    var sideQuestionEl = document.getElementById('sideQuestion');
    var sideQuestionTextEl = document.getElementById('sideQuestionText');
    var sideQuestionAnswerEl = document.getElementById('sideQuestionAnswer');
    var sideQuestionCloseEl = document.getElementById('sideQuestionClose');
    var sideQuestionRequestId = null;
    var sideQuestionContent = '';
    var sideQuestionSeq = 0;

    function closeSideQuestion() {
      sideQuestionRequestId = null;
      if (sideQuestionEl) sideQuestionEl.hidden = true;
    }
    if (sideQuestionCloseEl) {
      sideQuestionCloseEl.addEventListener('click', function() {
        closeSideQuestion();
        userInput.focus();
      });
    }

    var MAX_SEND_MESSAGE_CHARS = ${MAX_SEND_MESSAGE_CHARS};
    var MAX_SEND_MESSAGE_REFERENCES = ${MAX_SEND_MESSAGE_REFERENCES};
    var MAX_SIDE_QUESTION_CHARS = ${MAX_SIDE_QUESTION_CHARS};
    var MAX_COMMAND_WORDS_CHARS = ${MAX_COMMAND_WORDS_CHARS};
    var composerLimitShown = false;

    function refuseOverLimit(label, count, limit, unit) {
      composerLimitShown = true;
      showFollowUpStatus(
        label + ' (' + count.toLocaleString('en-US') + ' / ' + limit.toLocaleString('en-US') + ' ' + unit + ')',
        'error',
        true
      );
    }

    function clearComposerLimit() {
      if (!composerLimitShown) return;
      composerLimitShown = false;
      showFollowUpStatus('', 'queued', false);
    }

    function askSideQuestion(question) {
      if (!sideQuestionEl || !sideQuestionTextEl || !sideQuestionAnswerEl) return;
      if (question.length > MAX_SIDE_QUESTION_CHARS) {
        refuseOverLimit('Side question too long to send', question.length, MAX_SIDE_QUESTION_CHARS, 'characters');
        return;
      }
      clearComposerLimit();
      sideQuestionRequestId = 'side-' + Date.now() + '-' + (++sideQuestionSeq);
      sideQuestionContent = '';
      sideQuestionTextEl.textContent = question;
      sideQuestionAnswerEl.classList.remove('is-error');
      sideQuestionAnswerEl.textContent = 'Thinking…';
      sideQuestionEl.hidden = false;
      userInput.value = '';
      userInput.style.height = 'auto';
      saveComposerDraft();
      syncSendState();
      closeSlashMenu();
      vscode.postMessage({
        type: 'sideQuestion',
        payload: { question: question, requestId: sideQuestionRequestId },
      });
    }

    function openPlanDocument() {
      userInput.value = '';
      autoResize();
      saveComposerDraft();
      syncSendState();
      closeSlashMenu();
      vscode.postMessage({ type: 'openPlanDocument' });
    }

    // What the panel does itself with a typed command that is never part of the chat.
    function asideCommand(text) {
      var side = text.match(/^\\/(?:btw|side)\\s+([\\s\\S]+)$/);
      if (side) return function() { askSideQuestion(side[1].trim()); };
      if (/^\\/plan\\s+open$/i.test(text)) return openPlanDocument;
      var command = slashCommandIn(text);
      if (!command || command.entry.words === 'message') return null;
      return command.words !== '' && command.entry.words === 'none'
        ? function() { refuseCommandWords(command.entry.name); }
        : function() { runTypedCommand(command.entry.name, command.words); };
    }

    function slashCommandIn(text) {
      if (text.charAt(0) !== '/') return null;
      var name = text.split(/\\s/, 1)[0];
      var typed = name.toLowerCase();
      var entry = slashCommands.find(function(command) {
        return command.name === typed;
      }) || slashCommands.find(function(command) {
        return (command.aliases || []).indexOf(typed) !== -1;
      });
      return entry ? { entry: entry, words: text.slice(name.length).trim() } : null;
    }

    function refuseCommandWords(name) {
      composerLimitShown = true;
      showFollowUpStatus(
        name + ' takes no text after it. Send ' + name + ' alone to run it, or start the message with another word.',
        'error',
        true
      );
    }

    function runTypedCommand(name, words) {
      if (words.length > MAX_COMMAND_WORDS_CHARS) {
        refuseOverLimit('Too long for ' + name, words.length, MAX_COMMAND_WORDS_CHARS, 'characters');
        return;
      }
      closeSlashMenu();
      // A command about the whole chat waits for the reply, so what was typed stays to be sent then.
      if (words === '' || !streaming) {
        userInput.value = '';
        autoResize();
        saveComposerDraft();
        syncSendState();
      }
      vscode.postMessage({
        type: 'runSlashCommand',
        payload: words === '' ? { name: name } : { name: name, words: words },
      });
    }

    function sendMessage(oneTurnBehavior, generatedText, generatedReferences, generatedAdded) {
      if (composerBlocked() || awaitingComposerThread) return false;
      const generated = typeof generatedText === 'string';
      var isFollowUp = streaming;
      const added = generated ? generatedAdded || [] : composerAdded;
      const typedText = generated ? generatedText.trim() : userInput.value.trim();
      const aside = generated ? null : asideCommand(typedText);
      if (aside) {
        aside();
        return true;
      }
      const text = generated ? typedText : typedText || (pendingAttachmentCount === 1
        ? 'Please analyze the attached file.'
        : pendingAttachmentCount > 1
          ? 'Please analyze the attached files.'
          : '');
      if (!text) return false;
      if (text.length > MAX_SEND_MESSAGE_CHARS) {
        refuseOverLimit('Too long to send', text.length, MAX_SEND_MESSAGE_CHARS, 'characters');
        return false;
      }
      var activeFileReferences = (generated ? generatedReferences || [] : pendingFileReferences)
        .filter(function(ref) { return text.indexOf(ref.token) !== -1; })
        .map(function(ref) { return ref.reference; });
      if (activeFileReferences.length > MAX_SEND_MESSAGE_REFERENCES) {
        refuseOverLimit(
          'Too many files mentioned to send',
          activeFileReferences.length,
          MAX_SEND_MESSAGE_REFERENCES,
          'files'
        );
        return false;
      }
      if (!generated) clearComposerLimit();

      hideEmptyState();
      closeSlashMenu();
      if (!headerTitle.title) setHeaderTitle(text.slice(0, 120));
      var clientMessageId = 'msg-' + Date.now() + '-' + (++clientMessageSeq);
      var userMessageEl = addMessage('user', text);
      userMessageEl.setAttribute('data-client-message-id', clientMessageId);
      prependAuthor(userMessageEl, 'You said:');
      if (!generated) appendSentContext(userMessageEl);
      appendUserActions(userMessageEl, text);
      followTranscriptEnd(true);
      if (isFollowUp) {
        userMessageEl.setAttribute('data-delivery-state', 'queued');
        appendQueuedControls(userMessageEl, clientMessageId, text, added);
      } else {
        userMessageEl.setAttribute('data-delivery-state', 'sending');
        sendingClientMessageId = clientMessageId;
      }
      if (!generated) {
        userInput.value = '';
        userInput.style.height = 'auto';
        saveComposerDraft();
      }
      syncSendState();

      if (!isFollowUp) {
        showTyping();
        setStreaming(true);
        currentAssistantEl = null;
        accumulatedContent = '';
        activePlanCard = null;
      }

      var sendPayload = {
        text: text,
        browseWeb: generated ? false : browseWebEnabled,
        clientMessageId: clientMessageId
      };
      if (generated) sendPayload.standalone = true;
      if (added.length > 0) sendPayload.added = added;
      if (activeFileReferences.length > 0) sendPayload.references = activeFileReferences;
      if (isFollowUp) {
        sendPayload.followUpBehavior =
          oneTurnBehavior === 'queue' || oneTurnBehavior === 'steer'
            ? oneTurnBehavior
            : followUpBehavior;
      }
      lastSendPayload = sendPayload;
      vscode.postMessage({ type: 'sendMessage', payload: sendPayload });
      if (generated) {
        if (activeFileReferences.length > 0) {
          sentComposerState = {
            clientMessageId: clientMessageId,
            references: generatedReferences,
            browseWeb: browseWebEnabled
          };
        }
        return true;
      }
      sentComposerState = {
        clientMessageId: clientMessageId,
        references: pendingFileReferences,
        browseWeb: browseWebEnabled
      };
      pendingFileReferences = [];
      setBrowseWebEnabled(false);
      return true;
    }

    // ── Event listeners ───────────────────────────────────────────────────────
    const dictationBtn = document.getElementById('dictationBtn');
    const dictationStatus = document.getElementById('dictationStatus');
    const dictationSignIn = document.getElementById('dictationSignIn');
    dictationSignIn.addEventListener('click', function () {
      vscode.postMessage({ type: 'openSurface', payload: { surfaceId: 'signIn' } });
    });
    let dictationPending = false;
    let dictationId = 0;
    let dictationBinding = null;
    function resetDictation(status, needsSignIn) {
      dictationPending = false;
      dictationBtn.setAttribute('aria-pressed', 'false');
      dictationBtn.setAttribute('aria-label', 'Dictate with AGI Cloud');
      dictationBtn.title = 'Dictate with AGI Cloud';
      dictationStatus.textContent = status;
      dictationSignIn.hidden = needsSignIn !== true;
      syncSendState();
    }
    function cancelDictation() {
      if (!dictationPending) return;
      vscode.postMessage({ type: 'cancelDictation', payload: { id: dictationId } });
      dictationId++;
      resetDictation('');
    }
    dictationBtn.addEventListener('click', function () {
      if (dictationPending) {
        cancelDictation();
        return;
      }
      dictationPending = true;
      const id = ++dictationId;
      dictationBinding = { epoch: sessionBinding.epoch, revision: composerBinding.revision };
      dictationBtn.setAttribute('aria-pressed', 'true');
      dictationBtn.setAttribute('aria-label', 'Cancel dictation');
      dictationBtn.title = 'Cancel dictation';
      dictationSignIn.hidden = true;
      dictationStatus.textContent = 'Finish recording in your browser.';
      vscode.postMessage({ type: 'startDictation', payload: { id: id } });
    });
    window.addEventListener('pagehide', cancelDictation);

    sendBtn.addEventListener('click', function() { submitComposer(); });
    window.addEventListener('focus', function() {
      vscode.postMessage({ type: 'viewFocused' });
    });
    window.addEventListener('blur', function() {
      vscode.postMessage({ type: 'viewBlurred' });
    });
    if (stopBtn) {
      stopBtn.addEventListener('click', function() {
        if (stopBtn.getAttribute('aria-busy') === 'true') return;
        stopBtn.setAttribute('aria-busy', 'true');
        stopBtn.setAttribute('aria-label', 'Stopping');
        showFollowUpStatus('Stopping…', 'queued', true);
        vscode.postMessage({ type: 'cancel' });
      });
    }

    userInput.addEventListener('keydown', (e) => {
      if (e.isComposing || e.keyCode === 229) return;
      // The slash popup owns Enter while it is open: the highlighted command
      // runs instead of the literal "/name" being sent as a chat message.
      if (slashMenuIsOpen()) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          highlightSlashItem(slashHighlight + 1);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          highlightSlashItem(slashHighlight - 1);
          return;
        }
        if (isPlainEscape(e)) {
          e.preventDefault();
          closeSlashMenu();
          return;
        }
        if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
          e.preventDefault();
          if (runHighlightedSlashCommand()) return;
          closeSlashMenu();
          return;
        }
      }
      if (isPlainEscape(e) && mentionQuery !== null && !mentionDropdown.classList.contains('visible')) {
        hideMentionDropdown();
      }
      // @mention dropdown navigation
      if (mentionDropdown.classList.contains('visible')) {
        var items = mentionDropdown.querySelectorAll('.mention-item');
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          if (mentionIndex < items.length - 1) {
            updateMentionSelection(items, mentionIndex + 1);
          }
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          if (mentionIndex > 0) {
            updateMentionSelection(items, mentionIndex - 1);
          }
          return;
        }
        if (e.key === 'Enter' || e.key === 'Tab') {
          e.preventDefault();
          var sel = items[mentionIndex];
          if (sel && sel._mentionReference) insertMention(sel._mentionReference);
          return;
        }
        if (isPlainEscape(e)) {
          e.preventDefault();
          hideMentionDropdown();
          return;
        }
      }
      if (isPlainEscape(e) && dictationPending) {
        e.preventDefault();
        cancelDictation();
        return;
      }
      if (userInput.value.trim() === '' && frontApproval()) {
        if (isPlainEscape(e) && sideQuestionEl && !sideQuestionEl.hidden) {
          e.preventDefault();
          closeSideQuestion();
          return;
        }
        if (answerByKey(frontApproval(), e)) return;
      }
      if (isPlainEscape(e) && escapeStops && streaming && stopBtn) {
        e.preventDefault();
        stopBtn.click();
        return;
      }
      if (e.key === 'Enter') {
        var modifier = e.metaKey || e.ctrlKey;
        var needsModifier = enterNeedsModifier();
        if (needsModifier ? !modifier : e.shiftKey) return;
        e.preventDefault();
        var inverted = needsModifier ? e.shiftKey : modifier;
        var oneTurnBehavior = streaming && inverted
          ? (followUpBehavior === 'steer' ? 'queue' : 'steer')
          : undefined;
        submitComposer(oneTurnBehavior);
      }
    });

    function saveComposerDraft() {
      composerBinding.revision++;
      if (!userInput.value) composerAdded = [];
      if (composerAdded.length > 0) composerDraftsAdded.set(composerThreadId, composerAdded);
      else composerDraftsAdded.delete(composerThreadId);
      if (userInput.value) composerDrafts.set(composerThreadId, userInput.value);
      else composerDrafts.delete(composerThreadId);
      var state = vscode.getState() || {};
      delete state.composerDraft;
      state.composerDrafts = Array.from(composerDrafts);
      state.composerDraftsAdded = Array.from(composerDraftsAdded);
      if (!awaitingComposerThread) state.composerThreadId = composerThreadId;
      vscode.setState(state);
      vscode.postMessage({ type: 'composerState', payload: composerSnapshot() });
    }

    function showComposerDraft(threadId, adoptNewDraft) {
      if (!awaitingComposerThread && composerThreadId === threadId) return;
      if (adoptNewDraft && composerThreadId === null && !awaitingComposerThread) {
        composerDrafts.delete(null);
        composerDraftsAdded.delete(null);
      } else {
        userInput.value = composerDrafts.get(threadId) || '';
        composerAdded = composerDraftsAdded.get(threadId) || [];
        pendingFileReferences = [];
        hideMentionDropdown();
        clearComposerLimit();
      }
      composerThreadId = threadId;
      awaitingComposerThread = false;
      autoResize();
      saveComposerDraft();
      syncSendState();
    }

    userInput.addEventListener('input', function() {
      clearComposerLimit();
      autoResize();
      detectMention();
      saveComposerDraft();
      syncSendState();
    });

    (function restoreComposerDraft() {
      if (!awaitingComposerThread && !userInput.value && composerDrafts.has(null)) {
        userInput.value = composerDrafts.get(null);
        composerAdded = composerDraftsAdded.get(null) || [];
        autoResize();
      }
      syncSendState();
    })();

    function closeActionsMenu() {
      if (!actionsMenu) return;
      actionsMenu.classList.remove('open');
      actionsBtn.setAttribute('aria-expanded', 'false');
    }

    if (actionsMenu) {
      actionsBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        closeMenusExcept(actionsMenu);
        var isOpen = actionsMenu.classList.contains('open');
        actionsMenu.classList.toggle('open', !isOpen);
        actionsBtn.setAttribute('aria-expanded', String(!isOpen));
        if (!isOpen) focusMenuItem(actionsMenu, 0);
      });
      wireMenuKeyboard(actionsMenu, actionsBtn, closeActionsMenu);
      document.addEventListener('click', closeActionsMenu);
      actionsMenu.addEventListener('click', function (event) {
        event.stopPropagation();
      });
      var surfaceItems = actionsMenu.querySelectorAll('[data-surface]');
      for (var si = 0; si < surfaceItems.length; si++) {
        surfaceItems[si].addEventListener('click', function (event) {
          var surfaceId = event.currentTarget.dataset.surface;
          closeActionsMenu();
          if (surfaceId === 'sessions') {
            openSessionsSheet();
            return;
          }
          vscode.postMessage({ type: 'openSurface', payload: { surfaceId: surfaceId } });
        });
      }
      const customizeToggle = document.getElementById('customizeToggle');
      customizeToggle.addEventListener('click', function() {
        const open = customizeToggle.getAttribute('aria-expanded') !== 'true';
        customizeToggle.setAttribute('aria-expanded', String(open));
        document.getElementById('customizeItems').hidden = !open;
      });
      document.getElementById('openOutputStyles').addEventListener('click', function() {
        closeActionsMenu();
        vscode.postMessage({ type: 'openOutputStyles' });
      });
      document.getElementById('openNextEffort').addEventListener('click', function() {
        closeActionsMenu();
        vscode.postMessage({ type: 'openNextEffort' });
      });
      document.getElementById('toggleFocusView').addEventListener('click', function() {
        closeActionsMenu();
        actionsBtn.focus();
        vscode.postMessage({ type: 'toggleFocusView' });
      });
      document.getElementById('clearNextEffort').addEventListener('click', function() {
        vscode.postMessage({ type: 'clearNextEffort' });
        userInput.focus();
      });
      document.getElementById('openReplyBookmarks').addEventListener('click', function() {
        closeActionsMenu();
        vscode.postMessage({ type: 'openReplyBookmarks' });
      });
      document.getElementById('openAnsweredQuestions').addEventListener('click', function() {
        closeActionsMenu();
        actionsBtn.focus();
        vscode.postMessage({ type: 'openAnsweredQuestions' });
      });
      document.getElementById('openBackgroundCommands').addEventListener('click', function() {
        closeActionsMenu();
        actionsBtn.focus();
        vscode.postMessage({ type: 'openBackgroundCommands' });
      });
      if (menuAccountAction) {
        menuAccountAction.addEventListener('click', function () {
          closeActionsMenu();
          vscode.postMessage({ type: 'openSurface', payload: { surfaceId: accountSignedIn ? 'signOut' : 'signIn' } });
        });
      }
    }

    if (newChatBtn) newChatBtn.addEventListener('click', startNewChat);

    // ── Popover keyboard support (VSCX-14) ────────────────────────────────────
    // These containers claim role="menu", which tells a screen-reader user that
    // arrow keys move between items and Escape closes. Neither was implemented,
    // so the markup described navigation the widget did not have and keyboard
    // users could not reach the items at all.
    function menuItemsOf(container) {
      // The model popover uses menuitemradio; a selector limited to menuitem
      // would silently skip every entry in it.
      return Array.prototype.slice.call(
        container.querySelectorAll(
          '[role="menuitem"]:not([disabled]),[role="menuitemradio"]:not([disabled]),[role="menuitemcheckbox"]:not([disabled])',
        ),
      ).filter(function(item) { return !item.closest('[hidden]'); });
    }

    function focusMenuItem(container, index) {
      var items = menuItemsOf(container);
      if (items.length === 0) return;
      var bounded = ((index % items.length) + items.length) % items.length;
      items.forEach(function (item, i) {
        // Roving tabindex: exactly one item is tabbable at a time, so Tab
        // leaves the menu rather than walking every entry.
        item.setAttribute('tabindex', i === bounded ? '0' : '-1');
      });
      items[bounded].focus();
    }

    function wireMenuKeyboard(container, opener, close) {
      container.addEventListener('keydown', function (e) {
        var items = menuItemsOf(container);
        if (items.length === 0) return;
        // A search field inside a menu keeps its own caret keys.
        var inField = e.target && e.target.tagName === 'INPUT';
        if (inField && (e.key === 'Home' || e.key === 'End')) return;
        var current = items.indexOf(document.activeElement);
        if (inField && current < 0 && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
          // From the search field, ArrowDown enters the models and ArrowUp the
          // filters over them, so the filters are not in the way.
          var below = items.findIndex(function (item) {
            return item.getAttribute('role') === 'menuitemradio';
          });
          e.preventDefault();
          if (e.key === 'ArrowDown') focusMenuItem(container, below >= 0 ? below : 0);
          else focusMenuItem(container, below > 0 ? below - 1 : items.length - 1);
          return;
        }

        if (isPlainEscape(e)) {
          e.preventDefault();
          e.stopPropagation();
          close();
          if (opener) opener.focus();
          return;
        }
        if (e.key === 'Tab') {
          var level = container.querySelector('[role="radio"][tabindex="0"]');
          var onLevel = level && level.parentElement.contains(document.activeElement);
          if (level && onLevel === e.shiftKey) {
            e.preventDefault();
            (onLevel ? container.querySelector('input') : level).focus();
            return;
          }
          close();
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          focusMenuItem(container, current + 1);
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          focusMenuItem(container, current <= 0 ? items.length - 1 : current - 1);
          return;
        }
        if (e.key === 'Home') {
          e.preventDefault();
          focusMenuItem(container, 0);
          return;
        }
        if (e.key === 'End') {
          e.preventDefault();
          focusMenuItem(container, items.length - 1);
        }
      });
    }

    // ── Sessions sheet ────────────────────────────────────────────────────────
    var sessionsSource = 'local';
    var sessionsRows = [];
    var sessionsGroups = [];
    var sessionsSelecting = false;
    var selectedSessionIds = new Set();
    var maxSessionGroupSelection = ${MAX_SESSION_GROUP_SELECTION};
    var sessionsUnavailable = null;
    var sessionsRetryable = false;
    var sessionPinFocus = null;
    var sessionsLoading = false;
    var sessionsSearchState = null;
    var sessionsSearchTimer = null;
    var accountSignedIn = false;

    function updateSessionsGroupFilter() {
      var current = sessionsGroupFilter.value;
      sessionsGroupFilter.replaceChildren(new Option('All groups', ''), new Option('Ungrouped', 'ungrouped'));
      for (var group of sessionsGroups) sessionsGroupFilter.add(new Option(group.name, group.id));
      sessionsGroupFilter.value = (current === 'ungrouped' && sessionsGroups.length > 0) || sessionsGroups.some(function(group) {
        return group.id === current;
      }) ? current : '';
      sessionsGroupFilter.hidden = sessionsSource !== 'local' || sessionsGroups.length === 0;
      manageSessionGroups.hidden = sessionsGroupFilter.hidden;
    }

    function updateSessionSelection() {
      sessionsBulkActions.hidden = !sessionsSelecting;
      selectSessions.setAttribute('aria-pressed', String(sessionsSelecting));
      sessionsSelectionCount.textContent = selectedSessionIds.size + ' selected';
      moveSelectedSessions.disabled = selectedSessionIds.size === 0;
      for (var box of sessionsSheetList.querySelectorAll('[data-session-selection-id]')) {
        box.disabled = !box.checked && selectedSessionIds.size >= maxSessionGroupSelection;
      }
    }

    function clearSessionSelection() {
      selectedSessionIds.clear();
      updateSessionSelection();
    }

    function renderSessionsRows() {
      if (!sessionsSheetList) return;
      sessionsSheetList.replaceChildren();
      sessionsSheetList.setAttribute('aria-busy', String(sessionsLoading));
      if (sessionsLoading) {
        var loading = document.createElement('div');
        loading.className = 'sessions-sheet-empty';
        loading.setAttribute('role', 'status');
        loading.textContent = sessionsSource === 'local'
          ? 'Loading developer sessions…'
          : 'Loading cloud sessions…';
        sessionsSheetList.appendChild(loading);
        return;
      }
      var query = (sessionsSearch && !sessionsSearch.hidden ? sessionsSearch.value : '')
        .trim()
        .toLowerCase();
      var titleMatches = query === ''
        ? sessionsRows
        : sessionsRows.filter(function (row) {
            return row.title.toLowerCase().indexOf(query) !== -1;
          });
      var visible = titleMatches;
      if (sessionsSearchState && sessionsSource === 'local') {
        if (sessionsSearchState.pending) {
          var searching = document.createElement('div');
          searching.className = 'sessions-sheet-empty';
          searching.setAttribute('role', 'status');
          searching.textContent = L10N.searchingSessions;
          sessionsSheetList.appendChild(searching);
          return;
        }
        if (sessionsSearchState.unavailable) {
          var searchNotice = document.createElement('div');
          searchNotice.className = 'sessions-sheet-empty';
          searchNotice.setAttribute('role', 'status');
          searchNotice.textContent = sessionsSearchState.unavailable;
          sessionsSheetList.appendChild(searchNotice);
        } else {
          visible = sessionsSearchState.rows;
        }
        if (visible.length === 0) {
          var noMatch = document.createElement('div');
          noMatch.className = 'sessions-sheet-empty';
          noMatch.setAttribute('role', 'status');
          noMatch.textContent = fillText(L10N.noMatchingSessions, { query: sessionsSearchState.query });
          sessionsSheetList.appendChild(noMatch);
          return;
        }
      }
      if (sessionsUnavailable) {
        var notice = document.createElement('div');
        notice.className = 'sessions-sheet-empty';
        notice.setAttribute('role', 'status');
        notice.textContent = sessionsUnavailable;
        sessionsSheetList.appendChild(notice);
        if (sessionsRetryable) {
          var retryListing = document.createElement('button');
          retryListing.type = 'button';
          retryListing.className = 'error-retry';
          retryListing.textContent = L10N.retry;
          retryListing.addEventListener('click', function () {
            if (sessionsTabLocal) sessionsTabLocal.focus();
            requestSessions(sessionsSource);
          });
          sessionsSheetList.appendChild(retryListing);
        }
        if (visible.length === 0) return;
      }
      var unreadOnly = sessionsSource === 'local' && sessionsUnreadOnly.checked;
      if (unreadOnly) visible = visible.filter(function(row) { return row.unread === true; });
      var groupFilter = sessionsSource === 'local' ? sessionsGroupFilter.value : '';
      if (groupFilter) visible = visible.filter(function(row) {
        return groupFilter === 'ungrouped' ? !row.groupId : row.groupId === groupFilter;
      });
      if (visible.length === 0) {
        var empty = document.createElement('div');
        empty.className = 'sessions-sheet-empty';
        empty.textContent = unreadOnly
          ? 'No unread sessions'
          : groupFilter
            ? 'No sessions in this group'
            : sessionsSource === 'local'
            ? 'No chats in this workspace yet'
            : 'No cloud chats or AGI Code sessions yet';
        sessionsSheetList.appendChild(empty);
        return;
      }
      for (var i = 0; i < visible.length; i++) {
        (function (row) {
          var entry = document.createElement('div');
          entry.className = 'sessions-sheet-entry';
          entry.setAttribute('role', 'listitem');
          var selectRow = null;
          if (sessionsSelecting && row.source === 'local') {
            selectRow = document.createElement('input');
            selectRow.type = 'checkbox';
            selectRow.dataset.sessionSelectionId = row.id;
            selectRow.checked = selectedSessionIds.has(row.id);
            selectRow.disabled = !selectRow.checked && selectedSessionIds.size >= maxSessionGroupSelection;
            selectRow.setAttribute('aria-label', 'Select ' + row.title);
            selectRow.addEventListener('change', function () {
              if (selectRow.checked) selectedSessionIds.add(row.id);
              else selectedSessionIds.delete(row.id);
              updateSessionSelection();
            });
            entry.appendChild(selectRow);
          }
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'sessions-sheet-row';
          if (selectRow) button.tabIndex = -1;
          button.title = row.title;
          var title = document.createElement('span');
          title.className = 'sessions-sheet-row-title';
          title.textContent = row.title;
          var age = document.createElement('span');
          age.className = 'sessions-sheet-row-age';
          age.textContent = row.age;
          button.appendChild(title);
          button.appendChild(age);
          if (row.unread) button.dataset.unread = 'true';

          var metadata = document.createElement('span');
          metadata.className = 'sessions-sheet-row-meta';
          var details = [];
          if (row.pinned) details.push([L10N.sessionPinned, '']);
          if (row.unread) details.push(['Unread', '']);
          if (row.sourceLabel) details.push([row.sourceLabel, '']);
          var group = sessionsGroups.find(function(group) { return group.id === row.groupId; });
          if (group) details.push([group.name, 'sessions-sheet-row-group']);
          if (row.branch) details.push([row.branch, 'sessions-sheet-row-branch']);
          for (var detail of details) {
            if (metadata.childNodes.length) metadata.append(', ');
            var label = document.createElement('span');
            label.className = detail[1];
            label.textContent = detail[0];
            metadata.appendChild(label);
          }
          if (details.length) {
            button.appendChild(metadata);
            button.title = row.title + ', ' + metadata.textContent;
          }
          if (row.snippet) {
            var snippet = document.createElement('span');
            snippet.className = 'sessions-sheet-row-snippet';
            snippet.textContent = row.snippet;
            button.appendChild(snippet);
            button.title += ', ' + row.snippet;
          }
          button.addEventListener('click', function () {
            if (selectRow) {
              selectRow.click();
              selectRow.focus();
              return;
            }
            closeSessionsSheet();
            vscode.postMessage({
              type: 'openSessionRow',
              payload: { id: row.id, source: row.source },
            });
          });
          entry.appendChild(button);
          if (row.source === 'local' && !sessionsSelecting) {
            var rowActions = document.createElement('div');
            rowActions.className = 'sessions-row-actions';
            if (row.canPin && !sessionsSearchState) {
              var pin = document.createElement('button');
              var pinLabel = row.pinned ? L10N.unpinSession : L10N.pinSession;
              pin.type = 'button';
              pin.className = 'icon-btn';
              pin.dataset.sessionPinId = row.id;
              pin.title = pinLabel;
              pin.setAttribute('aria-label', pinLabel + ' ' + row.title);
              var pinIcon = document.createElement('span');
              pinIcon.className = 'codicon ' + (row.pinned ? 'codicon-pinned-dirty' : 'codicon-pinned');
              pinIcon.setAttribute('aria-hidden', 'true');
              pin.appendChild(pinIcon);
              pin.addEventListener('click', function () {
                if (document.activeElement === pin) sessionPinFocus = row.id;
                pin.disabled = true;
                vscode.postMessage({
                  type: 'setSessionPinned',
                  payload: { id: row.id, pinned: row.pinned !== true },
                });
              });
              rowActions.appendChild(pin);
            }
            var move = document.createElement('button');
            move.type = 'button';
            move.className = 'icon-btn';
            move.dataset.sessionGroupId = row.id;
            move.title = 'Move to group';
            move.setAttribute('aria-label', 'Move to group: ' + row.title);
            var folder = document.createElement('span');
            folder.className = 'codicon codicon-folder';
            folder.setAttribute('aria-hidden', 'true');
            move.appendChild(folder);
            move.addEventListener('click', function () {
              vscode.postMessage({ type: 'chooseSessionGroup', payload: { id: row.id } });
            });
            rowActions.appendChild(move);
            var mark = document.createElement('button');
            var markLabel = row.unread ? 'Mark as read' : 'Mark as unread';
            mark.type = 'button';
            mark.className = 'icon-btn';
            mark.dataset.sessionUnreadId = row.id;
            mark.title = markLabel;
            mark.setAttribute('aria-label', markLabel + ': ' + row.title);
            var icon = document.createElement('span');
            icon.className = 'codicon ' + (row.unread ? 'codicon-check' : 'codicon-circle-filled');
            icon.setAttribute('aria-hidden', 'true');
            mark.appendChild(icon);
            mark.addEventListener('click', function () {
              vscode.postMessage({
                type: 'setSessionUnread',
                payload: { id: row.id, unread: row.unread !== true }
              });
            });
            rowActions.appendChild(mark);
            entry.appendChild(rowActions);
          }
          sessionsSheetList.appendChild(entry);
        })(visible[i]);
      }
    }

    function requestSessions(source) {
      if (sessionsSearch && source !== sessionsSource) sessionsSearch.value = '';
      sessionsSource = source;
      sessionsRows = [];
      sessionsUnavailable = null;
      sessionsRetryable = false;
      sessionPinFocus = null;
      sessionsLoading = true;
      sessionsSearchState = null;
      if (sessionsSearchTimer) clearTimeout(sessionsSearchTimer);
      if (sessionsSearch) sessionsSearch.hidden = true;
      if (sessionsArchived) sessionsArchived.hidden = source !== 'local';
      sessionsUnreadFilter.hidden = source !== 'local';
      selectSessions.hidden = source !== 'local';
      sessionsSelecting = false;
      clearSessionSelection();
      updateSessionsGroupFilter();
      if (sessionsTabLocal) sessionsTabLocal.setAttribute('aria-selected', String(source === 'local'));
      if (sessionsTabCloud) sessionsTabCloud.setAttribute('aria-selected', String(source === 'cloud'));
      if (sessionsContinueInCloud) sessionsContinueInCloud.hidden = source !== 'cloud';
      renderSessionsRows();
      vscode.postMessage({ type: 'requestSessions', payload: { source: source } });
    }

    function openSessionsSheet() {
      if (!sessionsSheet) return;
      sessionsSheet.hidden = false;
      requestSessions(sessionsSource);
      if (sessionsSheetClose) sessionsSheetClose.focus();
    }

    function closeSessionsSheet() {
      if (!sessionsSheet) return;
      sessionsSheet.hidden = true;
      sessionsSelecting = false;
      clearSessionSelection();
      sessionsSearchState = null;
      if (sessionsSearchTimer) clearTimeout(sessionsSearchTimer);
      if (sessionsSearch) sessionsSearch.value = '';
      if (sessionsBtn) sessionsBtn.focus();
    }

    if (sessionsBtn) sessionsBtn.addEventListener('click', openSessionsSheet);
    if (sessionsSheetClose) sessionsSheetClose.addEventListener('click', closeSessionsSheet);
    if (sessionsContinueInCloud) {
      sessionsContinueInCloud.addEventListener('click', function () {
        vscode.postMessage({ type: 'continueInCloud' });
      });
    }
    if (sessionsTabLocal) {
      sessionsTabLocal.addEventListener('click', function () { requestSessions('local'); });
    }
    if (sessionsTabCloud) {
      sessionsTabCloud.addEventListener('click', function () { requestSessions('cloud'); });
    }
    function onSessionsSearchInput() {
      clearSessionSelection();
      var query = sessionsSearch ? sessionsSearch.value.trim() : '';
      if (sessionsSearchTimer) clearTimeout(sessionsSearchTimer);
      if (sessionsSource !== 'local' || query.length < 2) {
        sessionsSearchState = null;
        renderSessionsRows();
        return;
      }
      sessionsSearchState = { query: query, rows: [], unavailable: null, pending: true };
      renderSessionsRows();
      sessionsSearchTimer = setTimeout(function () {
        vscode.postMessage({ type: 'searchSessions', payload: { query: query } });
      }, 250);
    }

    if (sessionsSearch) sessionsSearch.addEventListener('input', onSessionsSearchInput);
    function changeSessionFilter() {
      clearSessionSelection();
      renderSessionsRows();
    }
    sessionsUnreadOnly.addEventListener('change', changeSessionFilter);
    sessionsGroupFilter.addEventListener('change', changeSessionFilter);
    selectSessions.addEventListener('click', function () {
      sessionsSelecting = !sessionsSelecting;
      clearSessionSelection();
      renderSessionsRows();
    });
    moveSelectedSessions.addEventListener('click', function () {
      if (selectedSessionIds.size)
        vscode.postMessage({ type: 'chooseSessionGroup', payload: { ids: Array.from(selectedSessionIds) } });
    });
    manageSessionGroups.addEventListener('click', function() {
      vscode.postMessage({ type: 'manageSessionGroups' });
    });
    if (sessionsArchived) {
      sessionsArchived.addEventListener('click', function () {
        closeSessionsSheet();
        vscode.postMessage({ type: 'openArchivedSessions' });
      });
    }
    if (sessionsSheet) {
      sessionsSheet.addEventListener('keydown', function (event) {
        if (isPlainEscape(event)) {
          event.preventDefault();
          closeSessionsSheet();
        }
      });
    }

    // ── Slash commands ────────────────────────────────────────────────────────
    var slashCommands = ${serializeForInlineScript(slashMenuEntries([]).map(slashCommandForPanel))};
    var slashRequested = false;
    var slashCommandsLoaded = false;
    var slashHighlight = -1;
    var slashIsTyped = false;

    function closeSlashMenu() {
      if (!slashMenu) return;
      slashMenu.classList.remove('open');
      slashHighlight = -1;
      userInput.removeAttribute('aria-activedescendant');
    }

    function slashMenuIsOpen() {
      return slashMenu !== null && slashMenu.classList.contains('open');
    }

    function slashMenuItems() {
      return slashMenu ? slashMenu.querySelectorAll('.slash-menu-item') : [];
    }

    function highlightSlashItem(index) {
      var items = slashMenuItems();
      if (items.length === 0) {
        slashHighlight = -1;
        userInput.removeAttribute('aria-activedescendant');
        return;
      }
      slashHighlight = ((index % items.length) + items.length) % items.length;
      for (var i = 0; i < items.length; i++) {
        items[i].classList.toggle('highlighted', i === slashHighlight);
      }
      var active = items[slashHighlight];
      if (slashIsTyped) userInput.setAttribute('aria-activedescendant', active.id);
      if (active.scrollIntoView) active.scrollIntoView({ block: 'nearest' });
    }

    function runHighlightedSlashCommand() {
      var items = slashMenuItems();
      var target = items[slashHighlight];
      if (!target) return false;
      target.click();
      return true;
    }

    function startNewChat() {
      // While a reply runs the person is asked first, and may keep this chat with all that is in it.
      if (!streaming) {
        cancelDictation();
        dictationBtn.hidden = true;
        invalidateAttachmentBatches();
      }
      vscode.postMessage({ type: 'newChat' });
    }

    function appendSlashEmpty(parent, text) {
      var empty = document.createElement('div');
      empty.className = 'slash-menu-empty';
      empty.textContent = text;
      parent.appendChild(empty);
    }

    function appendSlashCommand(parent, entry) {
      var item = document.createElement('button');
      item.type = 'button';
      item.className = 'slash-menu-item';
      item.setAttribute('role', 'menuitem');
      var name = document.createElement('span');
      name.className = 'slash-menu-item-name';
      name.textContent = entry.name;
      item.appendChild(name);
      if (entry.description) {
        var description = document.createElement('span');
        description.className = 'slash-menu-item-description';
        description.textContent = entry.description;
        item.appendChild(description);
      }
      item.addEventListener('click', function () {
        closeSlashMenu();
        if (slashIsTyped) {
          userInput.value = '';
          autoResize();
          saveComposerDraft();
          syncSendState();
        }
        vscode.postMessage({ type: 'runSlashCommand', payload: { name: entry.name } });
      });
      parent.appendChild(item);
    }

    function renderSlashMenu(filter) {
      if (!slashMenu || !slashList) return;
      slashList.replaceChildren();
      var needle = (filter || '').toLowerCase();
      var visible = slashCommands.filter(function (entry) {
        return needle === '' || entry.name.toLowerCase().indexOf(needle) === 0;
      });
      // "/usage" is found by its name; "/limits" by what a command says it does.
      if (visible.length === 0 && needle.length > 2) {
        visible = slashCommands.filter(function (entry) {
          return (entry.name + ' ' + (entry.description || '')).toLowerCase().indexOf(needle.slice(1)) !== -1;
        });
      }
      if (visible.length === 0) {
        appendSlashEmpty(slashList, slashCommandsLoaded ? 'No matching command' : 'Loading commands…');
        highlightSlashItem(0);
        return;
      }
      for (var i = 0; i < visible.length; i++) {
        appendSlashCommand(slashList, visible[i]);
      }
      var rendered = slashMenuItems();
      Array.from(rendered).forEach(function(item, index) {
        item.id = 'slashItem' + index;
        item.addEventListener('focus', function() { highlightSlashItem(index); });
        item.addEventListener('mousemove', function() {
          if (slashHighlight !== index) highlightSlashItem(index);
        });
      });
      highlightSlashItem(0);
    }

    // Typed at the start of the message box, the command takes the place of its own text; opened
    // from the menu beside a message being written, it leaves that message alone.
    function openSlashMenu(filter, typed) {
      if (!slashMenu) return;
      slashIsTyped = typed;
      closeMenusExcept(slashMenu);
      slashMenu.classList.add('open');
      renderSlashMenu(filter);
      if (!slashRequested) {
        slashRequested = true;
        vscode.postMessage({ type: 'requestSlashCommands' });
      }
    }

    function slashRenderFilter() {
      return slashIsTyped ? userInput.value : '';
    }

    if (slashBtn && slashMenu) {
      slashBtn.addEventListener('click', function (event) {
        event.stopPropagation();
        closePlusMenu();
        if (userInput.value === '') {
          focusComposer();
          userInput.value = '/';
          userInput.dispatchEvent(new Event('input', { bubbles: true }));
          return;
        }
        openSlashMenu('', false);
        focusMenuItem(slashMenu, 0);
      });
      wireMenuKeyboard(slashMenu, plusBtn, closeSlashMenu);
      slashMenu.addEventListener('click', function (event) { event.stopPropagation(); });
      document.addEventListener('click', closeSlashMenu);
      userInput.addEventListener('input', function () {
        var value = userInput.value;
        if (value.indexOf('/') === 0 && value.indexOf(' ') === -1) {
          openSlashMenu(value, true);
          return;
        }
        closeSlashMenu();
      });
      userInput.addEventListener('blur', function (event) {
        // Clicking an item blurs the textarea first; that click must still land.
        if (event.relatedTarget && slashMenu.contains(event.relatedTarget)) return;
        closeSlashMenu();
      });
    }

    function renderMenuAccount() {
      accountSignedIn = activeAccountStatus === 'signed-in';
      if (menuAccountName) {
        menuAccountName.textContent = accountSignedIn
          ? (activeAccountIdentity && (activeAccountIdentity.email || activeAccountIdentity.displayName)) || 'Signed in'
          : activeAccountStatus === 'expired'
            ? L10N.sessionExpired
            : 'Not signed in';
      }
      if (menuAccountPlan) {
        menuAccountPlan.textContent = !accountSignedIn || !activeAccountIdentity
          ? 'AGI Cloud account'
          : activeAccountIdentity.planName ? activeAccountIdentity.planName + ' plan' : '';
      }
      if (menuAccountActionLabel) {
        menuAccountActionLabel.textContent = accountSignedIn ? 'Sign out' : 'Sign in';
      }
      if (menuAccountAction) {
        var icon = menuAccountAction.querySelector('.codicon');
        if (icon) icon.className = 'codicon codicon-' + (accountSignedIn ? 'sign-out' : 'sign-in');
      }
      renderHeaderAccount();
      renderComposerSignIn();
    }

    // The account and plan sit in the header, where people look for them; the
    // menu and Settings only repeat them. Signed out, the same place is the one
    // obvious "Sign in", and it signs in rather than explaining how to.
    // The first letter or digit of the first and last words that have one, so
    // "Test (Ultra)" reads "TU", not "T(", and "Ana-María López" reads "AL".
    function accountInitials(name) {
      var initials = String(name || '').trim().split(/\\s+/).map(function (word) {
        var match = /[\\p{L}\\p{N}]/u.exec(word);
        return match ? match[0] : '';
      }).filter(Boolean);
      if (initials.length === 0) return '';
      var first = initials[0];
      var last = initials.length > 1 ? initials[initials.length - 1] : '';
      return (first + last).toLocaleUpperCase();
    }

    function renderHeaderAccount() {
      if (!headerAccount || !headerAccountLabel || !headerAccountAvatar) return;
      if (activeAccountStatus === 'loading') {
        headerAccount.hidden = true;
        return;
      }
      // A refused account is resolved from the notice, not by signing in again.
      if (accountNotice !== null && !accountSignedIn) {
        headerAccount.hidden = true;
        return;
      }
      headerAccount.hidden = false;
      headerAccount.dataset.state = activeAccountStatus;
      if (accountSignedIn) {
        var identity = activeAccountIdentity;
        var name = identity ? (identity.displayName || identity.email || '') : '';
        var plan = identity && identity.planName ? identity.planName : '';
        headerAccountAvatar.hidden = false;
        headerAccountAvatar.textContent = accountInitials(name) || '·';
        headerAccountLabel.textContent = plan;
        headerAccountLabel.hidden = plan === '';
        var who = name ? 'Signed in as ' + name : 'Signed in';
        if (identity && identity.email && identity.email !== name) who += ' (' + identity.email + ')';
        var described = who + (plan ? ', ' + plan + ' plan' : '') + '. Open account and usage.';
        headerAccount.title = described;
        headerAccount.setAttribute('aria-label', described);
        return;
      }
      headerAccountAvatar.hidden = true;
      headerAccountAvatar.textContent = '';
      headerAccountLabel.hidden = false;
      headerAccountLabel.textContent = activeAccountStatus === 'expired' ? L10N.signInAgain : 'Sign in';
      var signInHint = activeAccountStatus === 'expired'
        ? L10N.cloudSessionExpired
        : 'Sign in to AGI to use cloud models on your plan';
      headerAccount.title = signInHint;
      headerAccount.setAttribute('aria-label', signInHint);
    }

    if (headerAccount) {
      headerAccount.addEventListener('click', function () {
        vscode.postMessage({
          type: 'openSurface',
          payload: { surfaceId: accountSignedIn ? 'account' : 'signIn' },
        });
      });
    }

    // ── Composer status line ──────────────────────────────────────────────────
    function renderComposerSignIn() {
      // A local chat, or one on a key the CLI actually holds, runs without AGI.
      var independentSession = sessionBoundaryAuthoritative &&
        (activeRuntimeSource === 'unbounded' ||
          (activeRuntimeSource === 'user-api-key' && activeKeyStatus !== 'missing'));
      // The first view says how to sign in, not only the line under the composer.
      var signInWanted = activeAccountStatus === 'signed-out' && !independentSession;
      // The notice is the way on for a refused account, so it offers no Sign in of its own.
      var showSignInPrompts = signInWanted && accountNotice === null;
      // While the signed-out empty state is on screen it already offers Sign in,
      // so the composer's link (kept for a chat in the "Not set up" state) waits.
      var emptyStateNode = document.getElementById('emptyState');
      var signInPanelShown = showSignInPrompts &&
        Boolean(emptyStateNode && emptyStateNode.style.display !== 'none');
      if (composerStatusSignIn) {
        composerStatusSignIn.hidden = accountSignedIn || independentSession || signInPanelShown;
      }
      var signInPrompts = document.querySelectorAll('.signin-prompt');
      for (var promptIndex = 0; promptIndex < signInPrompts.length; promptIndex++) {
        signInPrompts[promptIndex].hidden = !showSignInPrompts;
      }
      // Own key and local models need the CLI; while it is missing or the
      // workspace is blocked, the runtime notice's action comes first.
      var otherWays = document.querySelectorAll('.empty-state-way[data-action="own-key"], .empty-state-way[data-action="local-model"]');
      for (var wayIndex = 0; wayIndex < otherWays.length; wayIndex++) {
        otherWays[wayIndex].hidden = !showSignInPrompts || runtimeBlock !== null || signInPending !== null;
      }
      // While a sign-in waits, the panel says so instead of offering Sign in again.
      for (var pendingIndex = 0; pendingIndex < signInPrompts.length; pendingIndex++) {
        if (signInPending !== null && signInPrompts[pendingIndex].closest('.empty-state-ways')) {
          signInPrompts[pendingIndex].hidden = true;
        }
      }
      paintSignInPending(signInWanted);
      if (activeAccountStatus !== 'loading') setChecklistItem('account', !signInWanted);
    }

    document.addEventListener('click', function (event) {
      var target = event.target;
      if (!(target instanceof Element)) return;
      var prompt = target.closest('[data-action="sign-in"]');
      if (prompt) vscode.postMessage({ type: 'openSurface', payload: { surfaceId: 'signIn' } });
    });

    if (composerStatusSignIn) {
      composerStatusSignIn.addEventListener('click', function () {
        vscode.postMessage({ type: 'openSurface', payload: { surfaceId: 'signIn' } });
      });
    }

    // ── Plus-menu toggle ──────────────────────────────────────────────────────
    if (plusBtn && plusMenu) {
      var closePlusMenu = function () {
        plusMenu.classList.remove('open');
        plusBtn.setAttribute('aria-expanded', 'false');
      };

      plusBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeMenusExcept(plusMenu);
        var isOpen = plusMenu.classList.contains('open');
        plusMenu.classList.toggle('open', !isOpen);
        plusBtn.setAttribute('aria-expanded', String(!isOpen));
        if (!isOpen) {
          fitMenu(plusMenu);
          // Availability is whatever the window holds right now, so it is read
          // on every open rather than cached from the last one.
          vscode.postMessage({ type: 'requestContextMenuState' });
          focusMenuItem(plusMenu, 0);
        }
      });
      plusBtn.addEventListener('keydown', function (e) {
        // Opening with the keyboard should land on the first item, which is
        // what role="menu" already promises.
        if (e.key === 'ArrowDown' && plusMenu.classList.contains('open')) {
          e.preventDefault();
          focusMenuItem(plusMenu, 0);
        }
      });
      wireMenuKeyboard(plusMenu, plusBtn, closePlusMenu);
      document.addEventListener('click', () => {
        closePlusMenu();
      });
      // "Add file" opens file picker via extension
      var plusMenuUpload = document.getElementById('plusMenuUpload');
      if (plusMenuUpload) {
        plusMenuUpload.addEventListener('click', () => {
          closePlusMenu();
          userInput.focus();
          vscode.postMessage({ type: 'openFilePicker' });
        });
      }
      if (plusMenuBrowse) {
        plusMenuBrowse.addEventListener('click', () => {
          plusMenu.classList.remove('open');
          plusBtn.setAttribute('aria-expanded', 'false');
          setBrowseWebEnabled(!browseWebEnabled);
          userInput.focus();
        });
      }
      var plusMenuSearchSetup = document.getElementById('plusMenuSearchSetup');
      if (plusMenuSearchSetup) {
        plusMenuSearchSetup.addEventListener('click', () => {
          closePlusMenu();
          vscode.postMessage({ type: 'setUpWebSearch' });
        });
      }
      var contextItems = plusMenu.querySelectorAll('[data-context-kind]');
      for (var ci = 0; ci < contextItems.length; ci++) {
        contextItems[ci].addEventListener('click', function(ev) {
          var item = ev.currentTarget;
          if (item.disabled) return;
          closePlusMenu();
          vscode.postMessage({
            type: 'attachContext',
            payload: { kind: item.getAttribute('data-context-kind') }
          });
          userInput.focus();
        });
      }
    }

    if (browseContextRemove) {
      browseContextRemove.addEventListener('click', function() {
        setBrowseWebEnabled(false);
        userInput.focus();
      });
    }

    if (projectContextRemove) {
      projectContextRemove.addEventListener('click', function() {
        setActiveProject(null);
        vscode.postMessage({ type: 'clearActiveProject' });
        userInput.focus();
      });
    }

    // Lists this page asked for and has not received. One that comes after the menu was closed
    // again is dropped; one the host sends by itself, for /model, opens the menu.
    var modelListsAsked = 0;

    function beginModelPicker() {
      closeMenusExcept(modelPopoverEl);
      openModelLoading();
      modelListsAsked++;
      vscode.postMessage({ type: 'openModelPopover' });
    }

    // Model pill opens inline model popover (v3)
    if (modelPill) {
      modelPill.addEventListener('click', (e) => {
        e.stopPropagation();
        if (modelPopoverEl && modelPopoverEl.classList.contains('open')) {
          closeModelPopover();
        } else {
          beginModelPicker();
        }
      });
      modelPill.addEventListener('keydown', function(e) {
        if (isPlainEscape(e) && modelPopoverEl && modelPopoverEl.classList.contains('open')) {
          e.preventDefault();
          closeModelPopover();
          modelPill.focus();
        }
      });
    }

    if (modelPopoverEl) {
      wireMenuKeyboard(modelPopoverEl, modelPill, closeModelPopover);
      // A character typed on a row goes to the picker's search field, which filters in place.
      modelPopoverEl.addEventListener('keydown', function(e) {
        if (!modelSheet || e.metaKey || e.ctrlKey || e.altKey) return;
        if (e.target && e.target.tagName === 'INPUT') return;
        if (e.key.length !== 1 || e.key === ' ') return;
        var field = modelPopoverEl.querySelector('[data-model-search]');
        if (!field) return;
        e.preventDefault();
        field.value += e.key;
        modelSheet.query = field.value;
        field.focus();
        renderModelSheetList();
      });
      modelPopoverEl.addEventListener('click', function(e) {
        e.stopPropagation();
      });
      document.addEventListener('click', closeModelPopover);
    }

    if (controlsSummary) {
      controlsSummary.setAttribute('aria-haspopup', 'menu');
      controlsSummary.setAttribute('aria-expanded', 'false');
      if (controlsPopoverEl) {
        wireMenuKeyboard(controlsPopoverEl, controlsSummary, closeControlsPopover);
      }
      controlsSummary.addEventListener('keydown', function(e) {
        if (e.key === 'ArrowDown' && controlsPopoverEl && controlsPopoverEl.classList.contains('open')) {
          e.preventDefault();
          focusMenuItem(controlsPopoverEl, 0);
        }
      });
      controlsSummary.addEventListener('click', (e) => {
        e.stopPropagation();
        if (controlsPopoverEl && controlsPopoverEl.classList.contains('open')) {
          closeControlsPopover();
          return;
        }
        closeMenusExcept(controlsPopoverEl);
        openControlsPopover();
      });
    }

    // ── A question AGI waits on ───────────────────────────────────────────────
    // Shown one at a time, oldest first. Two answers are on show, Allow and Deny;
    // the wider ways to allow wait behind the small arrow beside Allow.
    var approvalCards = {};
    var approvalOrder = [];
    var approvalDock = document.getElementById('approvalDock');
    var approvalAnnouncer = document.getElementById('approvalAnnouncer');
    var MAX_GUIDANCE_CHARS = ${REMOTE_CODE_LIMITS.guidanceLength};
    var APPROVAL_OUTCOMES = {
      once: L10N.allowedOnce,
      session: L10N.allowedInChat,
      always: L10N.alwaysAllowedOutcome,
      deny: L10N.denied,
      abort: L10N.turnStopped,
      expired: L10N.approvalExpired,
    };
    // One yes covers every later call of the kind, not the file on show, so it says "all".
    var ALLOW_IN_CHAT = {
      'shell commands': L10N.allowCommands,
      'file edits': L10N.allowEdits,
      'file writes': L10N.allowWrites,
      patches: L10N.allowPatches,
    };
    var APPROVAL_REASONS = {
      policy_rule: L10N.askPolicyRule,
      saved_rule: L10N.askSavedRule,
      untrusted_folder: L10N.askUntrustedFolder,
      protected_path: L10N.askProtectedPath,
      outside_folder: L10N.askOutsideFolder,
      sensitive_file: L10N.askSensitiveFile,
      repeated_action: L10N.askRepeatedAction,
      always_asks: L10N.askAlwaysAsks,
    };

    var APPROVAL_RECIPIENT_KEYS = ['to', 'cc', 'bcc', 'recipient', 'recipients', 'email', 'emails', 'channel', 'channel_id', 'user', 'users', 'phone', 'phone_number'];
    var APPROVAL_AMOUNT_KEYS = ['amount', 'price', 'total', 'cost', 'value'];
    var APPROVAL_ITEM_KEYS = ['item', 'product', 'sku', 'description', 'quantity'];

    function approvalArguments(detail) {
      if (!detail) return null;
      try {
        var parsed = JSON.parse(detail);
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
      } catch (error) {
        return null;
      }
    }

    function approvalValues(args, keys) {
      var values = [];
      for (var i = 0; i < keys.length; i++) {
        var value = args[keys[i]];
        if (value === undefined || value === null || value === '') continue;
        var list = Array.isArray(value) ? value : [value];
        for (var j = 0; j < list.length; j++) {
          if (typeof list[j] === 'string' || typeof list[j] === 'number') values.push(String(list[j]));
        }
      }
      return values;
    }

    function approvalHighlights(detail) {
      var args = approvalArguments(detail);
      if (!args) return [];
      var lines = [];
      var recipients = approvalValues(args, APPROVAL_RECIPIENT_KEYS);
      if (recipients.length > 0) lines.push({ label: L10N.sendsTo, value: recipients.join(', ') });
      var amounts = approvalValues(args, APPROVAL_AMOUNT_KEYS);
      if (amounts.length > 0) {
        var currency = approvalValues(args, ['currency'])[0];
        lines.push({ label: L10N.amount, value: amounts.join(', ') + (currency ? ' ' + currency : '') });
      }
      var items = approvalValues(args, APPROVAL_ITEM_KEYS);
      if (items.length > 0 && amounts.length > 0) lines.push({ label: L10N.forItem, value: items.join(', ') });
      return lines;
    }

    function frontApproval() {
      return approvalOrder && approvalOrder.length > 0 ? approvalCards[approvalOrder[0]] : null;
    }

    function describeWaiting() {
      var waits = approvalOrder.length > 0;
      if (waits) userInput.setAttribute('aria-describedby', approvalAnnouncer.id);
      else {
        approvalAnnouncer.textContent = '';
        userInput.removeAttribute('aria-describedby');
      }
      document.body.classList.toggle('is-waiting', waits);
    }

    function layOutApprovals() {
      approvalOrder.forEach(function(requestId, index) {
        var entry = approvalCards[requestId];
        if (index === 0 && entry.el.hidden) {
          entry.el.hidden = false;
          entry.shownAt = Date.now();
          entry.draftBefore = draftBegun();
          approvalAnnouncer.textContent = [entry.title]
            .concat(entry.about || [], entry.draftBefore ? [] : entry.keys || [])
            .join(' ');
        }
        if (index !== 0) entry.el.hidden = true;
        entry.position.textContent = approvalOrder.length > 1
          ? fillText(L10N.approvalPosition, { position: index + 1, count: approvalOrder.length })
          : '';
      });
      describeWaiting();
      syncMoveButtons();
      nameActivity(null);
      syncComposerPlaceholder();
      syncFollowUpButton();
    }

    // The answer is shown only after the host confirms it. Until then the card
    // is busy, so a second press cannot send a second answer.
    function setApprovalControlsBusy(card, busy) {
      if (busy) card.setAttribute('aria-busy', 'true');
      else card.removeAttribute('aria-busy');
      card.querySelectorAll('button').forEach(function(control) { control.disabled = busy; });
    }

    // A press that was already on its way when the question appeared answers nothing.
    var APPROVAL_SETTLE_MS = 400;

    function sendApprovalAnswer(entry, answer) {
      if (entry.el.getAttribute('aria-busy') === 'true') return false;
      if (Date.now() - entry.shownAt < APPROVAL_SETTLE_MS) return false;
      var note = entry.el.querySelector('.approval-card__not-sent');
      if (note) note.remove();
      entry.heldFocus = approvalDock.contains(document.activeElement);
      closeApprovalMenu(entry);
      setApprovalControlsBusy(entry.el, true);
      vscode.postMessage({
        type: 'respondToApproval',
        payload: Object.assign({ requestId: entry.requestId }, answer),
      });
      return true;
    }

    // The keys the buttons name work on the question and in the empty message box, where the
    // keyboard is put. A yes needs the modifier: a plain key would answer for a person who types.
    function answerByKey(entry, event) {
      var allows = entry.allowKey && event.key === 'Enter' && (event.metaKey || event.ctrlKey) &&
        !event.shiftKey && !event.altKey && pendingAttachmentCount === 0;
      if (!allows && !isPlainEscape(event)) return false;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) sendApprovalAnswer(entry, { decision: allows ? 'once' : 'deny' });
      return true;
    }

    // While AGI waits, what is typed in the message box answers it: an answer to
    // its question, or a no that says what to do instead. A message that was already
    // being written when the question appeared stays a message, and a command a command.
    // So does one that holds words an app put there, because an answer is taken as the person's.
    function questionForComposer() {
      var entry = frontApproval();
      return entry && !entry.draftBefore && composerAdded.length === 0 && !isCommandText(userInput.value.trim()) ? entry : null;
    }

    function isCommandText(text) {
      return asideCommand(text) !== null || slashCommandIn(text) !== null;
    }

    function answerFromComposer() {
      var entry = questionForComposer();
      var text = userInput.value.trim();
      if (!entry || text === '') return false;
      if (text.charAt(0) === '/' && slashMenuIsOpen() && slashMenuItems().length > 0) return false;
      if (pendingAttachmentCount > 0) {
        showFollowUpStatus(L10N.answerWithoutFiles, 'error', true);
        return true;
      }
      if (text.length > MAX_GUIDANCE_CHARS) {
        refuseOverLimit(L10N.answerTooLong, text.length, MAX_GUIDANCE_CHARS, 'characters');
        return true;
      }
      var sent = sendApprovalAnswer(entry, entry.question
        ? { decision: 'once', answer: text }
        : { decision: 'deny', guidance: text });
      if (!sent) return true;
      entry.typed = text;
      userInput.value = '';
      autoResize();
      saveComposerDraft();
      syncSendState();
      return true;
    }

    // What the person presses: Enter or the button. Text that arrives from an editor
    // command goes straight to sendMessage and never answers a question.
    function submitComposer(oneTurnBehavior) {
      if (!oneTurnBehavior && answerFromComposer()) return;
      sendMessage(oneTurnBehavior);
    }

    function putBackInComposer(text) {
      userInput.value = userInput.value.trim() === '' ? text : text + '\\n' + userInput.value;
      autoResize();
      saveComposerDraft();
      syncSendState();
    }

    function reopenApprovalCard(requestId) {
      var entry = approvalCards[requestId];
      if (!entry) return;
      setApprovalControlsBusy(entry.el, false);
      var note = document.createElement('div');
      note.className = 'approval-card__not-sent';
      note.setAttribute('role', 'alert');
      note.textContent = L10N.approvalNotSent;
      entry.el.insertBefore(note, entry.actions);
      if (entry.typed) putBackInComposer(entry.typed);
      entry.typed = '';
      placeApprovalFocus(entry);
    }

    // The page keeps its active element while the keyboard is in the code editor, so
    // only hasFocus says whether there is a keyboard here to move.
    function keyboardIsFree() {
      var active = document.activeElement;
      return document.hasFocus() &&
        (!active || active === document.body || approvalDock.contains(active));
    }

    // Never onto an answer: the next key of a person who is typing would press it.
    function placeApprovalFocus(entry) {
      if (entry.el.hidden || !keyboardIsFree()) return;
      if (document.querySelector('.sessions-sheet:not([hidden])')) return;
      if (userInput.disabled || entry.el.hasAttribute('data-serious')) placeFocus(entry.el);
      else focusComposer();
    }

    window.addEventListener('focus', function() {
      var waiting = frontApproval();
      if (waiting) placeApprovalFocus(waiting);
    });

    function approvalButton(label, decision, primary) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'approval-card__action' + (primary ? ' approval-card__action--primary' : '');
      if (decision) button.dataset.decision = decision;
      button.textContent = label;
      button.dir = 'auto';
      return button;
    }

    // One frame for both kinds of question: what it asks on top, the choices below.
    function mountApprovalEntry(payload, iconName, title) {
      hideEmptyState();
      var card = document.createElement('section');
      card.className = 'approval-card';
      card.dataset.requestId = payload.requestId;
      card.setAttribute('role', 'group');
      card.setAttribute('aria-label', title);
      card.tabIndex = -1;
      card.hidden = true;
      var head = document.createElement('div');
      head.className = 'approval-card__head';
      var icon = document.createElement('span');
      icon.className = 'codicon codicon-' + iconName;
      icon.setAttribute('aria-hidden', 'true');
      var heading = document.createElement('h3');
      heading.className = 'approval-card__title';
      heading.textContent = title;
      heading.dir = 'auto';
      var position = document.createElement('span');
      position.className = 'approval-card__position';
      head.append(icon, heading, position);
      var actions = document.createElement('div');
      actions.className = 'approval-card__actions';
      card.append(head, actions);
      var entry = {
        requestId: payload.requestId,
        el: card,
        head: head,
        actions: actions,
        position: position,
        title: title,
        icon: iconName,
      };
      card.addEventListener('keydown', function(event) {
        if (event.repeat && (event.key === 'Enter' || event.key === ' ' || event.key === 'Escape')) {
          event.preventDefault();
          event.stopPropagation();
          return;
        }
        if (event.key.length === 1 && !event.metaKey && !event.ctrlKey &&
            (event.key !== ' ' || event.target === card)) {
          focusComposer();
          return;
        }
        // Enter on a button presses that button, whatever is held with it.
        if (event.key === 'Enter' && event.target.closest('button')) return;
        answerByKey(entry, event);
      });
      return entry;
    }

    function showApprovalEntry(entry) {
      approvalCards[entry.requestId] = entry;
      approvalOrder.push(entry.requestId);
      approvalDock.appendChild(entry.el);
      if (entry.menu) approvalDock.appendChild(entry.menu);
      layOutApprovals();
      // The turn is blocked on this question, so the latest lines above it are in view too.
      followTranscriptEnd(true);
      placeApprovalFocus(entry);
    }

    function closeApprovalMenu(entry) {
      if (!entry.menu) return;
      entry.menu.classList.remove('open');
      entry.more.setAttribute('aria-expanded', 'false');
    }

    function addWiderWaysToAllow(entry, group, ways) {
      if (ways.length === 0) return;
      var more = approvalButton('', '', !entry.el.hasAttribute('data-serious'));
      more.classList.add('approval-card__more');
      more.title = L10N.allowMore;
      more.setAttribute('aria-label', L10N.allowMore);
      more.setAttribute('aria-haspopup', 'menu');
      more.setAttribute('aria-expanded', 'false');
      var chevron = document.createElement('span');
      chevron.className = 'codicon codicon-chevron-down';
      chevron.setAttribute('aria-hidden', 'true');
      more.appendChild(chevron);
      group.appendChild(more);
      var menu = document.createElement('div');
      menu.className = 'approval-menu';
      menu.setAttribute('role', 'menu');
      menu.setAttribute('aria-label', L10N.allowMore);
      ways.forEach(function(way) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'approval-menu__item';
        item.setAttribute('role', 'menuitem');
        item.dataset.decision = way.decision;
        var label = document.createElement('span');
        label.className = 'approval-menu__label';
        label.textContent = way.label;
        label.dir = 'auto';
        var hint = document.createElement('span');
        hint.className = 'approval-menu__hint';
        hint.textContent = way.hint;
        hint.dir = 'auto';
        item.append(label, hint);
        item.addEventListener('click', function() {
          sendApprovalAnswer(entry, { decision: way.decision });
        });
        menu.appendChild(item);
      });
      entry.more = more;
      entry.menu = menu;
      wireMenuKeyboard(menu, more, function() { closeApprovalMenu(entry); });
      more.addEventListener('click', function(event) {
        event.stopPropagation();
        var open = !menu.classList.contains('open');
        menu.classList.toggle('open', open);
        more.setAttribute('aria-expanded', String(open));
        if (!open) return;
        closeMenusExcept(menu);
        menu.style.setProperty('--approval-menu-bottom', entry.actions.offsetHeight + 4 + 'px');
        menu.style.setProperty('--menu-room', Math.max(0, entry.actions.getBoundingClientRect().top - 12) + 'px');
        focusMenuItem(menu, 0);
      });
    }

    document.addEventListener('click', function(event) {
      var entry = frontApproval();
      if (entry && entry.menu && !entry.menu.contains(event.target)) closeApprovalMenu(entry);
    });

    function changeCounts(change) {
      var counts = document.createElement('span');
      counts.className = 'change-counts';
      if (change.added > 0 || change.removed === 0) {
        var added = document.createElement('span');
        added.className = 'change-counts__added';
        added.textContent = '+' + change.added;
        counts.appendChild(added);
      }
      if (change.removed > 0) {
        var removed = document.createElement('span');
        removed.className = 'change-counts__removed';
        removed.textContent = '\u2212' + change.removed;
        counts.appendChild(removed);
      }
      return counts;
    }

    // Built from elements and text only: the lines come from files and models.
    function changeView(change) {
      var view = document.createElement('div');
      view.className = 'change-view';
      var numbered = change.rows.some(function(row) { return typeof row.line === 'number'; });
      if (!numbered) view.classList.add('change-view--plain');
      change.rows.forEach(function(row) {
        if (row.kind === 'gap' || row.kind === 'more') {
          var gap = document.createElement('div');
          gap.className = 'change-gap' + (row.kind === 'more' ? ' change-gap--' + row.what : '');
          gap.textContent = row.kind === 'more'
            ? pluralText(row.what === 'added' ? L10N.moreAdded : L10N.moreRemoved, row.count)
            : typeof row.count === 'number' ? pluralText(L10N.unchangedLines, row.count) : '…';
          gap.dir = 'auto';
          view.appendChild(gap);
          return;
        }
        var line = document.createElement('div');
        line.className = 'change-row change-row--' + row.kind;
        var number = document.createElement('span');
        number.className = 'change-row__line';
        number.textContent = typeof row.line === 'number' ? String(row.line) : '';
        var mark = document.createElement('span');
        mark.className = 'change-row__mark';
        mark.textContent = row.kind === 'added' ? '+' : row.kind === 'removed' ? '\u2212' : ' ';
        var text = document.createElement('span');
        text.className = 'change-row__text';
        if (row.mark) {
          var word = document.createElement('span');
          word.className = 'change-row__word';
          word.textContent = row.text.slice(row.mark[0], row.mark[1]);
          text.append(row.text.slice(0, row.mark[0]), word, row.text.slice(row.mark[1]));
        } else {
          text.textContent = row.text;
        }
        line.append(number, mark, text);
        view.appendChild(line);
      });
      if (change.hiddenRows > 0) {
        var more = document.createElement('div');
        more.className = 'change-gap';
        more.textContent = pluralText(L10N.moreLinesHidden, change.hiddenRows);
        more.dir = 'auto';
        view.appendChild(more);
      }
      return view;
    }

    function openInEditorButton(label, open) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'icon-btn change-file__open';
      button.title = label;
      button.setAttribute('aria-label', label);
      var icon = document.createElement('span');
      icon.className = 'codicon codicon-diff-single';
      icon.setAttribute('aria-hidden', 'true');
      button.appendChild(icon);
      button.addEventListener('click', function(event) {
        event.stopPropagation();
        open();
      });
      return button;
    }

    function approvalFileRow(payload, change, index, named) {
      var row = document.createElement('div');
      row.className = 'change-file approval-card__file';
      if (named) {
        var name = document.createElement('span');
        name.className = 'change-file__name';
        name.textContent = change.name;
        row.appendChild(name);
      }
      if (change.folder) {
        var folder = document.createElement('span');
        folder.className = 'change-file__folder';
        folder.textContent = change.folder;
        row.appendChild(folder);
      }
      row.title = change.path;
      row.appendChild(changeCounts(change));
      row.appendChild(openInEditorButton(
        payload.reviewable ? L10N.editBeforeAllowing : L10N.openInEditor,
        function() {
          vscode.postMessage({
            type: 'reviewApprovalChange',
            payload: { requestId: payload.requestId, index: index },
          });
        }
      ));
      return row;
    }

    // The runtime's own words stay the question wherever they say more than which
    // file it is about.
    var RUNTIME_QUESTIONS = {
      'Allow this command?': L10N.runCommand,
      'Allow this PowerShell command?': L10N.runCommand,
      'This command could be destructive. Allow it?': L10N.runDestructive,
      "This command turns the repository's git hooks off. Allow it?": L10N.runWithoutHooks,
    };

    function approvalTitle(payload) {
      var changes = payload.changes || [];
      if (changes.length === 0 || payload.askReason === 'protected_path') {
        return Object.prototype.hasOwnProperty.call(RUNTIME_QUESTIONS, payload.summary)
          ? RUNTIME_QUESTIONS[payload.summary]
          : payload.summary;
      }
      if (changes.length > 1) return pluralText(L10N.editFiles, changes.length);
      return fillText(changes[0].status === 'created' ? L10N.createFile : L10N.editFile, {
        name: changes[0].name,
      });
    }

    function approvalIcon(payload) {
      var changes = payload.changes || [];
      if (changes.length > 0) return changes[0].status === 'created' && changes.length === 1 ? 'new-file' : 'edit';
      if (payload.command) return 'terminal';
      return 'shield';
    }

    function approvalNotes(payload, extra) {
      var notes = document.createElement('div');
      notes.className = 'approval-card__notes';
      approvalHighlights(payload.detail).forEach(function(line) {
        var highlight = document.createElement('p');
        highlight.className = 'approval-card__highlight';
        var label = document.createElement('span');
        label.className = 'approval-card__highlight-label';
        label.textContent = line.label + ': ';
        var value = document.createElement('span');
        value.textContent = line.value;
        highlight.append(label, value);
        notes.appendChild(highlight);
      });
      var lines = extra.slice();
      if (APPROVAL_REASONS[payload.askReason]) lines.push(APPROVAL_REASONS[payload.askReason]);
      if (payload.riskLevel === 'high' && payload.reversible === false) lines.push(L10N.cannotBeUndone);
      lines.forEach(function(line) {
        var note = document.createElement('p');
        note.className = 'approval-card__note';
        note.textContent = line;
        note.dir = 'auto';
        notes.appendChild(note);
      });
      return notes.childNodes.length > 0 ? notes : null;
    }

    function renderApprovalCard(payload) {
      if (approvalCards[payload.requestId]) return;
      var entry = mountApprovalEntry(payload, approvalIcon(payload), approvalTitle(payload));
      var card = entry.el;
      var changes = payload.changes || [];
      // The host asks for a slower answer: no choice is filled and the question takes the keyboard.
      if (payload.riskLevel === 'high') card.setAttribute('data-serious', '');

      var body = document.createElement('div');
      body.className = 'approval-card__body';
      body.tabIndex = 0;
      body.setAttribute('role', 'region');
      body.setAttribute('aria-label', L10N.approvalContent);
      var extra = [];
      if (changes.length === 1) {
        card.insertBefore(approvalFileRow(payload, changes[0], 0, false), entry.actions);
        body.appendChild(changeView(changes[0]));
      } else if (changes.length > 1) {
        changes.forEach(function(change, index) {
          body.appendChild(approvalFileRow(payload, change, index, true));
          body.appendChild(changeView(change));
        });
      } else if (payload.command && payload.detail.indexOf(payload.command) === 0) {
        var command = document.createElement('pre');
        command.className = 'approval-card__command';
        command.textContent = payload.command;
        body.appendChild(command);
        extra = payload.detail.slice(payload.command.length).split('\\n').filter(function(line) {
          return line.trim() !== '';
        });
      } else if (payload.detail) {
        var detail = document.createElement('pre');
        detail.className = 'approval-card__detail';
        detail.textContent = payload.detail;
        body.appendChild(detail);
      }
      if (body.childNodes.length > 0) card.insertBefore(body, entry.actions);
      if (changes.length === 0 && payload.reviewable) {
        entry.head.insertBefore(openInEditorButton(L10N.editBeforeAllowing, function() {
          vscode.postMessage({ type: 'reviewApprovalChange', payload: { requestId: payload.requestId } });
        }), entry.position);
      }
      var notes = approvalNotes(payload, extra);
      if (notes) card.insertBefore(notes, entry.actions);

      entry.about = changes.length > 0
        ? changes.map(function(change) { return change.path; })
        : payload.command ? [payload.command] : [];
      // The lines of a change are read by going into them; the question names the file.
      var described = [changes.length > 0 ? null : body, notes].filter(function(part) {
        return part && part.childNodes.length > 0;
      });
      described.forEach(function(part, index) { part.id = 'approval-' + payload.requestId + '-' + index; });
      var describedBy = described.map(function(part) { return part.id; }).join(' ');
      if (describedBy) card.setAttribute('aria-describedby', describedBy);

      var allowGroup = document.createElement('span');
      allowGroup.className = 'approval-card__allow';
      var allow = approvalButton(L10N.allow, 'once', true);
      entry.allowKey = payload.riskLevel !== 'high';
      allow.title = L10N.allowOnce;
      if (describedBy) allow.setAttribute('aria-describedby', describedBy);
      allow.addEventListener('click', function() { sendApprovalAnswer(entry, { decision: 'once' }); });
      allowGroup.appendChild(allow);
      var ways = [];
      // Fewer ways to say yes where a yes cannot be taken back.
      var lasting = payload.riskLevel !== 'high';
      if (lasting && payload.sessionScopeOffered !== false) {
        ways.push({
          decision: 'session',
          label: ALLOW_IN_CHAT[payload.toolLabel] ||
            fillText(L10N.allowInChat, { what: payload.toolLabel }),
          hint: L10N.allowInChatHint,
        });
      }
      if (lasting && payload.alwaysAllow) {
        ways.push({ decision: 'always', label: L10N.alwaysAllow, hint: L10N.alwaysAllowHint });
      }
      addWiderWaysToAllow(entry, allowGroup, ways);
      var deny = approvalButton(L10N.deny, 'deny', false);
      deny.title = L10N.denyHint;
      entry.keys = (entry.allowKey ? [L10N.allowOnce + ' (' + MOD_KEY_LABEL + '+Enter)'] : []).concat(deny.title)
        .map(function(key) { return key + '.'; });
      deny.addEventListener('click', function() { sendApprovalAnswer(entry, { decision: 'deny' }); });
      entry.actions.append(allowGroup, deny);
      showApprovalEntry(entry);
      return card;
    }

    function renderQuestionCard(payload) {
      if (approvalCards[payload.requestId]) return;
      var entry = mountApprovalEntry(payload, 'comment-discussion', payload.question.text);
      entry.question = true;
      const options = payload.question.options;
      const detailsByLabel = new Map((payload.question.optionDetails || []).map(function(option) {
        return [option.label, option];
      }));
      const choices = document.createElement('div');
      choices.className = 'question-options';
      options.forEach(function(label) {
        const option = document.createElement('div');
        option.className = 'question-option';
        const button = approvalButton('', '', false);
        button.dataset.answer = label;
        const name = document.createElement('span');
        name.className = 'question-option__label';
        name.textContent = label;
        button.appendChild(name);
        button.addEventListener('click', function() {
          sendApprovalAnswer(entry, { decision: 'once', answer: label });
        });
        option.appendChild(button);
        const detail = detailsByLabel.get(label);
        if (detail && detail.description) {
          const description = document.createElement('span');
          description.className = 'question-option__description';
          description.textContent = detail.description;
          button.appendChild(description);
        }
        if (detail && detail.preview) {
          const preview = document.createElement('details');
          preview.className = 'question-option__preview';
          const toggle = document.createElement('summary');
          toggle.textContent = L10N.preview;
          toggle.setAttribute('aria-label', L10N.preview + ' ' + label);
          const snippet = document.createElement('pre');
          snippet.className = 'tool-call__code';
          snippet.tabIndex = 0;
          snippet.textContent = detail.preview;
          preview.append(toggle, snippet);
          option.appendChild(preview);
        }
        choices.appendChild(option);
      });
      if (options.length > 0) entry.el.insertBefore(choices, entry.actions);
      var skip = approvalButton(L10N.skipQuestion, 'deny', false);
      skip.classList.add('approval-card__action--quiet');
      skip.title = L10N.skipQuestionHint;
      entry.keys = [L10N.skipQuestion + ' (Esc): ' + skip.title];
      skip.addEventListener('click', function() { sendApprovalAnswer(entry, { decision: 'deny' }); });
      entry.actions.appendChild(skip);
      showApprovalEntry(entry);
      return entry.el;
    }

    function clearApprovals() {
      approvalCards = {};
      approvalOrder = [];
      approvalDock.textContent = '';
      describeWaiting();
      syncMoveButtons();
      syncComposerPlaceholder();
    }

    function restartPendingToolClocks() {
      var now = Date.now();
      var ids = Object.keys(toolCallMap);
      for (var i = 0; i < ids.length; i++) {
        var row = toolCallMap[ids[i]];
        if (row && row.el && row.el.classList.contains('tool-call--pending')) row.startedAt = now;
      }
    }

    function approvalOutcomeText(entry, outcome, answer, reason) {
      if (reason) return reason;
      if (!entry.question && outcome === 'deny' && entry.typed) {
        return fillText(L10N.deniedWith, { text: entry.typed });
      }
      if (!entry.question) return APPROVAL_OUTCOMES[outcome] || APPROVAL_OUTCOMES.expired;
      if (outcome === 'once') {
        return answer ? fillText(L10N.questionAnswered, { answer: answer }) : L10N.questionAnsweredPlain;
      }
      return outcome === 'deny' ? L10N.questionSkipped : APPROVAL_OUTCOMES.expired;
    }

    function resolveApprovalCard(requestId, outcome, answer, reason) {
      var allowed = outcome === 'once' || outcome === 'session' || outcome === 'always';
      if (allowed) restartPendingToolClocks();
      var entry = approvalCards[requestId];
      if (!entry) return;
      delete approvalCards[requestId];
      approvalOrder = approvalOrder.filter(function(id) { return id !== requestId; });
      var heldFocus = entry.heldFocus || approvalDock.contains(document.activeElement);
      entry.el.remove();
      if (entry.menu) entry.menu.remove();
      // Answered elsewhere at the same moment: what was typed here did not go through.
      if (entry.typed && outcome !== (entry.question ? 'once' : 'deny')) {
        putBackInComposer(entry.typed);
        entry.typed = '';
      }

      var note = document.createElement('div');
      note.className = 'approval-note';
      note.dataset.requestId = requestId;
      var icon = document.createElement('span');
      icon.className = 'codicon codicon-' + (allowed ? 'check' : 'circle-slash');
      icon.setAttribute('aria-hidden', 'true');
      var outcomeEl = document.createElement('span');
      outcomeEl.className = 'approval-card__outcome';
      outcomeEl.textContent = approvalOutcomeText(entry, outcome, answer, reason);
      outcomeEl.title = entry.title;
      outcomeEl.dir = 'auto';
      note.append(icon, outcomeEl);
      (toolCallList || messagesEl).appendChild(note);

      layOutApprovals();
      followTranscriptEnd();
      if (!heldFocus || !keyboardIsFree()) return;
      var next = frontApproval();
      if (next) placeApprovalFocus(next);
      else focusComposer();
    }

    // ── Editor context chips ──────────────────────────────────────────────────
    var editorContextStrip = document.getElementById('editorContextStrip');
    var EDITOR_CONTEXT_ICONS = {
      'active-file': 'codicon-file',
      selection: 'codicon-selection',
      problems: 'codicon-warning',
    };

    function renderEditorContext(chips) {
      if (!editorContextStrip) return;
      editorContextStrip.replaceChildren();
      for (var i = 0; i < chips.length; i++) {
        (function (entry) {
          var chip = document.createElement('span');
          chip.className = 'attachment-chip';
          chip.title = entry.label;
          chip.setAttribute('role', 'listitem');

          var icon = document.createElement('span');
          icon.className = 'codicon ' + (EDITOR_CONTEXT_ICONS[entry.kind] || 'codicon-file');
          icon.setAttribute('aria-hidden', 'true');
          chip.appendChild(icon);

          var label = document.createElement('span');
          label.className = 'attachment-chip__name';
          label.textContent = entry.label;
          chip.appendChild(label);

          var remove = document.createElement('button');
          remove.type = 'button';
          remove.className = 'attachment-chip__remove';
          remove.setAttribute('aria-label', 'Do not send ' + entry.label);
          remove.textContent = '\u00d7';
          remove.addEventListener('click', function () {
            vscode.postMessage({ type: 'dismissEditorContext', payload: { id: entry.id } });
            userInput.focus();
          });
          chip.appendChild(remove);

          editorContextStrip.appendChild(chip);
        })(chips[i]);
      }
      editorContextStrip.classList.toggle('visible', chips.length > 0);
    }

    // ── Composer drag-drop + paste-image (P0 #3, 2026-05-21) ──────────────────
    var composerCard = document.getElementById('composerCard');
    var attachmentStrip = document.getElementById('attachmentStrip');
    // Local ledger: name → chipElement for "uploading" state. The host owns
    // the durable attachment list via addToContext; this strip is purely a
    // visual confirmation that the drop/paste was received.
    var pendingAttachmentChips = {};
    var attachmentBatchSeq = 0;
    var attachmentGeneration = 0;

    // The host's attachFiles Zod ceiling, in decimal bytes. A larger bound
    // here is not a looser limit, it is a dropped batch: the schema rejects
    // the whole message, so the sibling files lose their ack and their chips
    // never leave "uploading".
    var MAX_ATTACHMENT_BYTES = ${MAX_COMPOSER_ATTACHMENT_BYTES};

    function invalidateAttachmentBatches() {
      attachmentGeneration++;
      var batches = Object.keys(pendingAttachmentChips);
      for (var batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        var entries = pendingAttachmentChips[batches[batchIndex]] || [];
        for (var entryIndex = 0; entryIndex < entries.length; entryIndex++) {
          entries[entryIndex].chip.remove();
        }
      }
      pendingAttachmentChips = {};
      renderAttachmentStrip();
    }

    function renderAttachmentStrip() {
      syncSendState();
      if (!attachmentStrip) return;
      attachmentStrip.classList.toggle(
        'visible',
        attachmentStrip.children.length > 0,
      );
    }

    function attachmentChipById(id) {
      if (!attachmentStrip || !id) return null;
      var chips = attachmentStrip.querySelectorAll('[data-attachment-id]');
      for (var i = 0; i < chips.length; i++) {
        if (chips[i].getAttribute('data-attachment-id') === id) return chips[i];
      }
      return null;
    }

    function markAttachmentsQueued(ids) {
      for (var i = 0; i < ids.length; i++) {
        var chip = attachmentChipById(ids[i]);
        if (!chip || chip.getAttribute('data-queued') === '1') continue;
        chip.setAttribute('data-queued', '1');
        chip.classList.add('queued');
        if (pendingAttachmentCount > 0) pendingAttachmentCount--;
      }
      syncSendState();
    }

    function releaseAttachments(ids) {
      for (var i = 0; i < ids.length; i++) {
        var chip = attachmentChipById(ids[i]);
        if (!chip || chip.getAttribute('data-queued') !== '1') continue;
        chip.removeAttribute('data-queued');
        chip.classList.remove('queued');
        pendingAttachmentCount++;
      }
      syncSendState();
    }

    function consumeAttachments(ids) {
      for (var i = 0; i < ids.length; i++) {
        var chip = attachmentChipById(ids[i]);
        if (!chip) continue;
        if (chip.getAttribute('data-queued') !== '1' && pendingAttachmentCount > 0) {
          pendingAttachmentCount--;
        }
        chip.remove();
      }
      renderAttachmentStrip();
    }

    var FILE_ICON_BY_EXTENSION = {
      png: 'file-media', jpg: 'file-media', jpeg: 'file-media', gif: 'file-media', webp: 'file-media', svg: 'file-media',
      pdf: 'file-pdf',
      zip: 'file-zip', gz: 'file-zip', tar: 'file-zip',
      md: 'markdown', txt: 'file-text',
      json: 'json', yaml: 'file-code', yml: 'file-code', toml: 'file-code', xml: 'file-code',
      ts: 'file-code', tsx: 'file-code', js: 'file-code', jsx: 'file-code', py: 'file-code', rs: 'file-code',
      go: 'file-code', java: 'file-code', rb: 'file-code', c: 'file-code', cpp: 'file-code', cs: 'file-code',
      css: 'file-code', html: 'file-code', sh: 'terminal', csv: 'table',
    };

    function fileIconFor(name) {
      var dot = name.lastIndexOf('.');
      var extension = dot === -1 ? '' : name.slice(dot + 1).toLowerCase();
      return FILE_ICON_BY_EXTENSION[extension] || 'file';
    }

    function formatFileSize(bytes) {
      if (!bytes) return '';
      if (bytes < 1024) return bytes + ' B';
      if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
      return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
    }

    function makeAttachmentChip(name, state, file) {
      var chip = document.createElement('span');
      chip.className = 'attachment-chip' + (state ? ' ' + state : '');
      chip.setAttribute('role', 'listitem');
      chip.setAttribute('data-source-name', name);

      var icon;
      if (file && file.type && file.type.indexOf('image/') === 0 && typeof URL.createObjectURL === 'function') {
        icon = document.createElement('img');
        icon.className = 'attachment-chip__thumb';
        icon.alt = '';
        // A blob: URL is local to this webview (img-src allows blob: for these
        // thumbnails only, VSCODE-THUMBNAIL-BLOB-CSP-01); it is released once drawn.
        icon.src = URL.createObjectURL(file);
        icon.addEventListener('load', function () { URL.revokeObjectURL(icon.src); }, { once: true });
      } else {
        icon = document.createElement('span');
        icon.className = 'codicon codicon-' + fileIconFor(name);
        icon.setAttribute('aria-hidden', 'true');
      }

      var label = document.createElement('span');
      label.className = 'attachment-chip__name';
      label.textContent = name;
      var size = file ? formatFileSize(file.size) : '';
      chip.title = size ? name + ', ' + size : name;

      var removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.className = 'attachment-chip__remove';
      removeBtn.setAttribute('aria-label', 'Remove attachment ' + name);
      removeBtn.textContent = '×';
      removeBtn.addEventListener('click', function() {
        var attachId = chip.getAttribute('data-attachment-id');
        if (attachId) {
          // Host owns the pending file: removal must delete it there too.
          vscode.postMessage({ type: 'removePendingAttachment', payload: { id: attachId } });
          if (chip.getAttribute('data-queued') !== '1' && pendingAttachmentCount > 0) {
            pendingAttachmentCount--;
          }
        } else if (chip.classList.contains('uploading')) {
          // No host id yet, defer the removal until attachFilesAck assigns one.
          chip.setAttribute('data-remove-requested', '1');
          saveComposerDraft();
          return;
        }
        chip.remove();
        saveComposerDraft();
        renderAttachmentStrip();
        userInput.focus();
      });

      chip.appendChild(icon);
      chip.appendChild(label);
      if (size) {
        var sizeEl = document.createElement('span');
        sizeEl.className = 'attachment-chip__size';
        sizeEl.textContent = size;
        chip.appendChild(sizeEl);
      }
      chip.appendChild(removeBtn);
      return chip;
    }

    function describeAttachmentLimit(chip, name, limit) {
      if (!limit) return;
      var note = document.createElement('span');
      note.className = 'attachment-chip__size';
      note.textContent = 'Truncated';
      note.setAttribute('aria-label', 'Only the first ' + limit.toLocaleString() + ' characters are sent');
      chip.insertBefore(note, chip.querySelector('.attachment-chip__remove'));
      chip.title = name + ': only the first ' + limit.toLocaleString() + ' characters are sent';
    }

    function readFileAsDataUrl(file) {
      return new Promise(function(resolve, reject) {
        var reader = new FileReader();
        reader.onload = function() { resolve(String(reader.result || '')); };
        reader.onerror = function() { reject(new Error('read failed')); };
        reader.readAsDataURL(file);
      });
    }

    function acceptIncomingFiles(fileList) {
      if (!fileList || fileList.length === 0) return;
      var files = Array.from(fileList).slice(0, ${MAX_COMPOSER_ATTACHMENT_BATCH});

      // Render uploading chips immediately so the user sees the drop landed.
      var batchKey = 'batch_' + (++attachmentBatchSeq);
      var batchGeneration = attachmentGeneration;
      pendingAttachmentChips[batchKey] = [];
      for (var i = 0; i < files.length; i++) {
        var f = files[i];
        if (!f) continue;
        if (f.size > MAX_ATTACHMENT_BYTES) {
          var failChip = makeAttachmentChip(f.name + ' (too large)', 'failed');
          if (attachmentStrip) attachmentStrip.appendChild(failChip);
          continue;
        }
        var chip = makeAttachmentChip(f.name, 'uploading', f);
        if (attachmentStrip) attachmentStrip.appendChild(chip);
        pendingAttachmentChips[batchKey].push({ name: f.name, chip: chip });
      }
      // Files past the batch limit were dropped silently (VSCODE-DROP-ATTACHMENT-OVERFLOW-01).
      var skippedCount = fileList.length - files.length;
      if (skippedCount > 0 && attachmentStrip) {
        attachmentStrip.appendChild(makeAttachmentChip(
          pluralText(L10N.attachmentsOverflow, skippedCount, { max: String(${MAX_COMPOSER_ATTACHMENT_BATCH}) }),
          'failed'
        ));
      }
      saveComposerDraft();
      renderAttachmentStrip();

      // Read all files in parallel, then post a single attachFiles message.
      Promise.all(files.map(function(f) {
        if (!f || f.size > MAX_ATTACHMENT_BYTES) return null;
        return readFileAsDataUrl(f).then(function(dataUrl) {
          return {
            name: f.name || 'attachment',
            mimeType: f.type || 'application/octet-stream',
            sizeBytes: f.size || 0,
            dataUrl: dataUrl,
          };
        }).catch(function() { return null; });
      })).then(function(results) {
        if (batchGeneration !== attachmentGeneration) {
          var staleEntries = pendingAttachmentChips[batchKey] || [];
          for (var staleIndex = 0; staleIndex < staleEntries.length; staleIndex++) {
            staleEntries[staleIndex].chip.remove();
          }
          delete pendingAttachmentChips[batchKey];
          renderAttachmentStrip();
          return;
        }
        var payload = results.filter(function(entry) { return entry !== null; });
        if (payload.length === 0) {
          // Mark every uploading chip in this batch as failed.
          var entries = pendingAttachmentChips[batchKey] || [];
          for (var j = 0; j < entries.length; j++) {
            entries[j].chip.classList.remove('uploading');
            entries[j].chip.classList.add('failed');
          }
          delete pendingAttachmentChips[batchKey];
          return;
        }
        vscode.postMessage({ type: 'attachFiles', payload: { files: payload } });
      });
    }

    if (composerCard) {
      composerCard.addEventListener('dragover', function(e) {
        if (!e.dataTransfer || !e.dataTransfer.types) return;
        if (Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') < 0) return;
        e.preventDefault();
        composerCard.classList.add('dragover');
      });
      composerCard.addEventListener('dragleave', function(e) {
        // Only clear when the cursor leaves the card, not when crossing
        // a nested child element.
        if (composerCard.contains(e.relatedTarget)) return;
        composerCard.classList.remove('dragover');
      });
      composerCard.addEventListener('drop', function(e) {
        if (!e.dataTransfer) return;
        e.preventDefault();
        composerCard.classList.remove('dragover');
        acceptIncomingFiles(e.dataTransfer.files);
      });
    }

    const pictureInput = document.getElementById('pictureInput');
    document.getElementById('plusMenuPicture').addEventListener('click', function() {
      plusMenu.classList.remove('open');
      if (plusBtn) plusBtn.setAttribute('aria-expanded', 'false');
      pictureInput.click();
    });
    pictureInput.addEventListener('change', function() {
      acceptIncomingFiles(pictureInput.files);
      pictureInput.value = '';
      focusComposer();
    });

    // Paste handler on the textarea, captures clipboard images (e.g. screenshot
    // from grim/Snipping Tool) without inserting the binary blob into the input.
    userInput.addEventListener('paste', function(e) {
      var items = e.clipboardData ? e.clipboardData.items : null;
      if (!items) return;
      var pasted = [];
      for (var k = 0; k < items.length; k++) {
        var item = items[k];
        if (!item) continue;
        if (item.kind === 'file') {
          var file = item.getAsFile();
          if (file) pasted.push(file);
        }
      }
      if (pasted.length > 0) {
        e.preventDefault();
        acceptIncomingFiles(pasted);
      }
    });

    // ── Messages from extension ───────────────────────────────────────────────
    window.addEventListener('message', (event) => {
      const msg = event.data;

      if (msg.type === 'dictationAvailability') {
        dictationBtn.hidden = !msg.payload.enabled;
        if (dictationBtn.hidden) {
          cancelDictation();
          resetDictation('');
        }
        return;
      }
      if (msg.type === 'nextEffort') {
        document.getElementById('nextEffortNotice').hidden = !msg.payload.label;
        document.getElementById('nextEffortLabel').textContent = msg.payload.label
          ? msg.payload.label + ' effort for the next message'
          : '';
        return;
      }
      if (msg.type === 'replyBookmarkChanged') {
        const payload = msg.payload;
        if (payload.epoch !== sessionBinding.epoch) return;
        for (const button of messagesEl.querySelectorAll('.message-action--bookmark')) {
          if (
            (payload.buttonId !== undefined && button.dataset.bookmarkButton === String(payload.buttonId)) ||
            button.dataset.replyIndex === String(payload.index)
          ) {
            button.dataset.replyIndex = String(payload.index);
            markReplyBookmark(button, payload.bookmarked === true);
          }
        }
        return;
      }
      if (msg.type === 'dictationResult') {
        if (!dictationPending || msg.payload.id !== dictationId) return;
        const binding = dictationBinding;
        if (binding.epoch !== sessionBinding.epoch || binding.revision !== composerBinding.revision) {
          resetDictation('The draft changed during dictation.');
          return;
        }
        if (msg.payload.error) {
          resetDictation(msg.payload.error, msg.payload.needsSignIn);
          return;
        }
        const next = userInput.value + (userInput.value && !/\\s$/.test(userInput.value) ? ' ' : '') + msg.payload.text;
        if (next.length > MAX_SEND_MESSAGE_CHARS) {
          resetDictation('The transcript would exceed the draft limit.');
          return;
        }
        userInput.value = next;
        userInput.dispatchEvent(new Event('input', { bubbles: true }));
        focusUnasked(userInput);
        resetDictation('');
        return;
      }
      if (msg.type === 'sessionBinding') {
        cancelDictation();
        resetDictation('');
        sessionBinding.epoch = msg.payload.epoch;
        if (msg.payload.composerThreadId !== undefined) {
          var boundFrom = composerBinding.revision;
          showComposerDraft(msg.payload.composerThreadId, false);
          composerMove = { from: boundFrom, to: composerBinding.revision };
        }
        vscode.postMessage({ type: 'composerState', payload: composerSnapshot() });
        return;
      }

      if (msg.type === 'turnStarted') {
        removeTyping();
        showTyping();
        setStreaming(true);
        currentAssistantEl = null;
        accumulatedContent = '';
        activePlanCard = null;
        activeQueuedClientMessageId = msg.payload.clientMessageId;
        if (!userMessageById(activeQueuedClientMessageId)) {
          var restoredQueuedUser = addMessage('user', msg.payload.text || 'Queued follow-up');
          restoredQueuedUser.setAttribute('data-client-message-id', activeQueuedClientMessageId);
        }
        setUserMessageState(activeQueuedClientMessageId, 'running');
        removeQueuedControls(activeQueuedClientMessageId);
        showFollowUpStatus(
          msg.payload.queueRemaining > 0
            ? 'Starting queued follow-up, ' + msg.payload.queueRemaining + ' waiting'
            : 'Starting queued follow-up',
          'queued',
          msg.payload.queueRemaining > 0
        );
      }

      else if (msg.type === 'turnResumed') {
        removeTyping();
        showTyping();
        setStreaming(true);
        currentAssistantEl = null;
        accumulatedContent = '';
      }

      else if (msg.type === 'token') {
        settleSending('');
        if (!currentAssistantEl) {
          currentAssistantEl = addMessage('assistant', '');
          accumulatedContent = '';
        }
        accumulatedContent += msg.payload.text;
        // Render markdown incrementally so there is no raw-markdown → HTML
        // flash at stream completion. renderAssistant falls back to escaped
        // plain text if window.agiRender is not yet loaded.
        renderAssistantInto(currentAssistantEl, accumulatedContent);
        bindCodeBlockActions(currentAssistantEl);
        showTyping();
        followTranscriptEnd();
      }

      else if (msg.type === 'streamReplaced') {
        if (!currentAssistantEl) currentAssistantEl = addMessage('assistant', '');
        accumulatedContent = msg.payload.text;
        renderAssistantInto(currentAssistantEl, accumulatedContent);
        bindCodeBlockActions(currentAssistantEl);
        followTranscriptEnd();
      }

      else if (msg.type === 'done') {
        removeTyping();
        settleSending('');
        if (currentAssistantEl && accumulatedContent) {
          // Content is already rendered; re-render once to ensure the final
          // token is flushed, then bind actions on any code blocks.
          renderAssistantInto(currentAssistantEl, accumulatedContent);
          prependAuthor(
            currentAssistantEl,
            msg.payload && msg.payload.modelLabel ? 'AGI (' + msg.payload.modelLabel + ') replied:' : 'AGI replied:'
          );
          bindCodeBlockActions(currentAssistantEl);
          appendMessageActions(currentAssistantEl, accumulatedContent, answerMeta(msg.payload));
          if (turnSources.length > 0) appendSources(currentAssistantEl, turnSources);
          if (msg.payload && msg.payload.turnId && msg.payload.changedFiles > 0) {
            appendTurnChanges(currentAssistantEl, msg.payload.turnId, msg.payload.changedFiles, true);
          }
        }
        if (msg.payload && msg.payload.turnId) noteEndedTurn(msg.payload.turnId);
        // A stopped answer otherwise ends mid-sentence and reads as complete. A stop
        // before the first word still ends the turn, so it gets its own marker.
        if (msg.payload && msg.payload.stopped) {
          // The host reports one Stop twice, from the interrupt call and from the
          // runtime's own event; the second report finds the note already there.
          var lastShown = messagesEl.lastElementChild;
          var alreadyMarked = currentAssistantEl
            ? currentAssistantEl.querySelector('.message-stopped-row')
            : lastShown && lastShown.querySelector('.message-stopped-row');
          if (!alreadyMarked) appendStoppedNote(currentAssistantEl || addMessage('assistant', ''));
        }
        turnSources = [];
        finalizeToolCallStack();
        if (msg.payload && msg.payload.providerLabel) {
          updateProviderBadge(msg.payload.providerLabel, msg.payload.brandColor || 'var(--border)');
        }
        setStreaming(false);
        // A reply stopped before it wrote a word still lists the files it wrote.
        if (msg.payload && msg.payload.turnId && msg.payload.changedFiles > 0) {
          turnChangesBox(msg.payload.turnId, msg.payload.changedFiles);
        }
        if (activeQueuedClientMessageId) {
          setUserMessageState(activeQueuedClientMessageId, '');
          activeQueuedClientMessageId = null;
        }
        currentAssistantEl = null;
        accumulatedContent = '';
        followTranscriptEnd();
      }

      else if (msg.type === 'contextUsage') {
        renderContextUsage(msg.payload.usedTokens, msg.payload.contextWindow);
      }
      else if (msg.type === 'contextWarningPreference') {
        contextWarningPercent = msg.payload.percent;
        if (contextUsageMeasurement) {
          renderContextUsage(contextUsageMeasurement.usedTokens, contextUsageMeasurement.contextWindow);
        }
      }
      else if (msg.type === 'focusViewChanged') {
        setFocusView(msg.payload.enabled);
      }

      else if (msg.type === 'sourceList') {
        collectSources((msg.payload && msg.payload.sources) || []);
      }

      else if (msg.type === 'answerRating') {
        var ratedRow = messagesEl.querySelector(
          '.message-actions[data-answer-key="' + msg.payload.key + '"]'
        );
        if (ratedRow) paintAnswerRating(ratedRow, msg.payload.rating);
      }

      else if (msg.type === 'progressUpdate') {
        removeTyping();
        upsertProgressEl(
          msg.payload.progressId,
          msg.payload.summary,
          msg.payload.detail,
          msg.payload.status
        );
      }

      else if (msg.type === 'planUpdate') {
        removeTyping();
        upsertPlanCard(msg.payload);
      }

      else if (msg.type === 'todosUpdate') {
        upsertTodoCard(msg.payload.items);
        if (streaming) showTyping();
      }

      else if (msg.type === 'planDecisionNotSent') {
        if (activePlanCard) {
          activePlanCard.decided = false;
          renderPlanDecision();
        }
      }

      else if (msg.type === 'toolCallStart') {
        removeTyping();
        settleSending('');
        createToolCallEl(
          msg.payload.toolUseId,
          msg.payload.name,
          msg.payload.category,
          msg.payload.summary,
          msg.payload.input,
          msg.payload.changes
        );
      }

      else if (msg.type === 'toolCallCanMove') {
        offerMoveToBackground(msg.payload.toolUseId);
      }

      else if (msg.type === 'toolCallChanges') {
        var waitingWrite = toolCallMap[msg.payload.toolUseId];
        if (waitingWrite && waitingWrite.kind === 'write') showToolChanges(waitingWrite, msg.payload.changes);
      }

      else if (msg.type === 'toolCallEnd') {
        var tcEnd = toolCallMap[msg.payload.toolUseId];
        if (tcEnd) {
          tcEnd.el.classList.remove('tool-call--pending');
          var tcDenied = msg.payload.denied === true;
          var tcFailed = msg.payload.isError && !tcDenied;
          tcEnd.el.classList.add(
            tcDenied ? 'tool-call--denied' : tcFailed ? 'tool-call--error' : 'tool-call--done');
          if (tcFailed) toolCallStackHasError = true;
          removeMoveButton(tcEnd);
          if (tcDenied) tcEnd.responseEl.textContent = toolOutputText(msg.payload.output);
          else renderToolResponse(tcEnd, msg.payload.output, tcFailed);
          if (!tcEnd.showsChange || msg.payload.isError) tcEnd.responseSection.style.display = '';
          var elapsedMs =
            typeof tcEnd.startedAt === 'number'
              ? Math.max(0, Date.now() - tcEnd.startedAt)
              : msg.payload.elapsedMs;
          // A moment says nothing about the work, so only a wait is timed.
          if (typeof elapsedMs === 'number' && elapsedMs >= 1000) {
            tcEnd.timeEl.textContent = formatElapsedMs(elapsedMs);
          }
          settleToolIcon(tcEnd, tcFailed);
          if (msg.payload.isError) tcEnd.countsEl.textContent = '';
          if (!msg.payload.isError && tcEnd.showsChange && !focusView) openToolRow(tcEnd, true);
          updateActivitySummary(tcEnd.summaryText, false);
        }
      }

      else if (msg.type === 'error') {
        removeTyping();
        if (toolCallStack) {
          toolCallStackHasError = true;
          finalizeToolCallStack();
        }
        var refusedSend = msg.payload.refusedSend;
        if (refusedSend) {
          // Nothing was sent: take the bubble back, keep the prompt, say why in one line.
          var refusedBubble = userMessageById(refusedSend.clientMessageId);
          sendingClientMessageId = null;
          var staleNotices = messagesEl.querySelectorAll('.message.error.notice');
          for (var ni = 0; ni < staleNotices.length; ni++) staleNotices[ni].remove();
          if (!userInput.value) {
            // Only an empty composer gives the prompt back; the bubble leaves with it.
            if (refusedBubble) refusedBubble.remove();
            prefillComposer(refusedSend.text, refusedSend.added);
            var sentState = sentComposerState;
            if (sentState && sentState.clientMessageId === refusedSend.clientMessageId) {
              pendingFileReferences = sentState.references;
              setBrowseWebEnabled(sentState.browseWeb);
            }
          } else if (refusedBubble) {
            // The user already typed the next prompt: keep the refused one visible as not sent.
            refusedBubble.setAttribute('data-delivery-state', 'failed');
          }
          if (messagesEl.querySelector('.message') === null && emptyStateEl) {
            emptyStateEl.style.display = '';
            renderComposerSignIn();
          }
          addErrorMessage(msg.payload, true);
        } else {
          addErrorMessage(msg.payload);
          settleSending('failed');
        }
        setStreaming(false);
        if (activeQueuedClientMessageId) {
          setUserMessageState(activeQueuedClientMessageId, 'failed');
          activeQueuedClientMessageId = null;
        }
        currentAssistantEl = null;
      }

      else if (msg.type === 'turnUnfinished') {
        showUnfinishedTurn(msg.payload);
      }

      else if (msg.type === 'sessionNotice') {
        addMessage('system', msg.payload.message);
      }

      else if (msg.type === 'conversationBoundaryChanged') {
        var boundaryUser = userMessageById(msg.payload.clientMessageId);
        messagesEl.replaceChildren();
        renderSubagents([]);
        addMessage('system', msg.payload.message);
        if (boundaryUser) {
          messagesEl.appendChild(boundaryUser);
        } else {
          boundaryUser = addMessage('user', msg.payload.text || 'Continue in the new session');
          boundaryUser.setAttribute('data-client-message-id', msg.payload.clientMessageId);
        }
        emptyStateEl = null;
        currentAssistantEl = null;
        accumulatedContent = '';
        activePlanCard = null;
        todoCard = null;
        if (streaming) showTyping();
        followTranscriptEnd(true);
      }

      else if (msg.type === 'followUpStatus') {
        markAttachmentsQueued(msg.payload.attachmentIds || []);
        if (msg.payload.kind !== 'queued' && msg.payload.kind !== 'queue-fallback') {
          removeQueuedControls(msg.payload.clientMessageId);
        }
        if (msg.payload.kind === 'steered') {
          setUserMessageState(msg.payload.clientMessageId, 'steered');
        } else if (msg.payload.kind === 'cancelled') {
          setUserMessageState(msg.payload.clientMessageId, 'cancelled');
        } else if (msg.payload.kind === 'error') {
          setUserMessageState(msg.payload.clientMessageId, 'failed');
        } else {
          setUserMessageState(msg.payload.clientMessageId, 'queued');
        }
        showFollowUpStatus(
          msg.payload.message,
          msg.payload.kind,
          msg.payload.kind === 'queued' || msg.payload.kind === 'queue-fallback'
        );
      }

      else if (msg.type === 'followUpBehavior') {
        followUpBehavior = msg.payload.behavior === 'steer' ? 'steer' : 'queue';
        escapeStops = msg.payload.escapeStops === true;
        enterBehavior =
          msg.payload.enterBehavior === 'modifier' || msg.payload.enterBehavior === 'modifierIfMultiline'
            ? msg.payload.enterBehavior
            : 'enter';
        setStreaming(streaming);
      }

      else if (msg.type === 'model') {
        // A model choice can cause the CLI to establish a different provider
        // boundary. Do not carry the previous session's trust label forward
        // while that next route is unresolved.
        resetAuthoritativeSessionBoundary();
        // Match by comparing option.value directly rather than building a CSS
        // selector via string concat, a model id containing a quote/"]" would
        // throw a SyntaxError and break model display (audit 218 L1726).
        let opt = null;
        for (const o of modelSelect.options) {
          if (o.value === msg.payload.model) { opt = o; break; }
        }
        if (opt) {
          modelSelect.value = msg.payload.model;
          currentModelLabel = opt.dataset.displayLabel || opt.text; renderModelPill();
        } else if (modelPill) {
          currentModelLabel = msg.payload.model; renderModelPill();
        }
      }

      else if (msg.type === 'modelPickerData') {
        var payload = msg.payload || {};
        var sheetOpen = Boolean(modelPopoverEl && modelPopoverEl.classList.contains('open'));
        var asked = !payload.refresh && modelListsAsked > 0;
        if (asked) modelListsAsked--;
        // A late answer never reopens a sheet the user already closed.
        if (sheetOpen || (!payload.refresh && !asked)) {
          openModelPopover(payload.groups || [], payload.currentModel || modelSelect.value, payload.refresh === true);
        }
      }

      else if (msg.type === 'providerBadge') {
        updateProviderBadge(msg.payload.providerLabel);
      }

      else if (msg.type === 'sessionBoundary') {
        applyAuthoritativeSessionBoundary(
          msg.payload.trustMode, msg.payload.provider, msg.payload.keyStatus);
      }

      else if (msg.type === 'sessionKeyStatus') {
        var keyStatus = msg.payload && msg.payload.status;
        if (keyStatus === 'configured' || keyStatus === 'missing' || keyStatus === 'unknown') {
          activeKeyStatus = keyStatus;
          renderSessionIdentity();
        }
      }

      else if (msg.type === 'mcpAuthRequired') {
        if (msg.payload && msg.payload.server) renderMcpAuthCard(String(msg.payload.server));
      }

      else if (msg.type === 'mcpReconnected') {
        if (msg.payload && msg.payload.server) {
          settleMcpAuthCard(String(msg.payload.server), msg.payload.ok === true);
        }
      }

      else if (msg.type === 'webSearchSetup') {
        webSearchNeedsKey = Boolean(msg.payload && msg.payload.needsKey);
        renderSearchSetup();
      }

      else if (msg.type === 'webSearchGate') {
        webSearchDenial = msg.payload && msg.payload.denied
          ? { title: String(msg.payload.title), message: String(msg.payload.message) }
          : null;
        renderBrowseAvailability();
      }

      else if (msg.type === 'runtimeStatus') {
        if (!runtimeStatusEl || !runtimeStatusTitleEl || !runtimeStatusMessageEl || !runtimeSettingsBtn) return;
        runtimeCliMissing = msg.payload.cliMissing === true;
        renderRuntimeAvailability(msg.payload.status, msg.payload.message);
      }

      else if (msg.type === 'accountNotice') {
        renderAccountNotice(msg.payload);
      }

      else if (msg.type === 'accountStatus') {
        activeAccountStatus = msg.payload.status || 'signed-out';
        activeAccountIdentity = msg.payload.identity || null;
        if (accountNotice !== null) renderAccountNotice(accountNotice);
        renderMenuAccount();
        if (lastUsageMeterPayload) renderUsageMeter(lastUsageMeterPayload);
        if (activeRuntimeSource) updateRuntimePill(activeRuntimeSource);
      }

      else if (msg.type === 'sessionsList') {
        if (msg.payload.source === sessionsSource) {
          var restorePinFocus = sessionPinFocus !== null && !sessionsSheet.hidden &&
            (document.activeElement === document.body ||
              document.activeElement?.dataset.sessionPinId === sessionPinFocus);
          sessionsLoading = false;
          sessionsRows = msg.payload.rows || [];
          if (sessionsSource === 'local') {
            sessionsGroups = msg.payload.groups || [];
            updateSessionsGroupFilter();
          }
          sessionsUnavailable = msg.payload.unavailable || null;
          sessionsRetryable = msg.payload.retryable === true;
          if (sessionsSearch) sessionsSearch.hidden = sessionsRows.length === 0;
          renderSessionsRows();
          if (restorePinFocus) {
            var pinToFocus = Array.from(sessionsSheetList.querySelectorAll('[data-session-pin-id]'))
              .find(function (button) { return button.dataset.sessionPinId === sessionPinFocus; });
            focusUnasked(pinToFocus || sessionsTabLocal);
          }
          sessionPinFocus = null;
        }
      }

      else if (msg.type === 'sessionsSearchResults') {
        if (sessionsSearchState && msg.payload.query === sessionsSearchState.query) {
          sessionsSearchState = {
            query: msg.payload.query,
            rows: msg.payload.rows || [],
            unavailable: msg.payload.unavailable || null,
            pending: false,
          };
          renderSessionsRows();
        }
      }

      else if (msg.type === 'sessionUnreadChanged') {
        var focused = document.activeElement?.dataset.sessionUnreadId;
        var lists = [sessionsRows, sessionsSearchState?.rows ?? []];
        for (var rows of lists) {
          for (var row of rows) {
            if (row.source === 'local' && row.id === msg.payload.id) row.unread = msg.payload.unread;
          }
        }
        if (sessionsSheet.hidden || sessionsSource !== 'local') return;
        renderSessionsRows();
        if (focused) {
          var next = Array.from(sessionsSheetList.querySelectorAll('[data-session-unread-id]'))
            .find(function(button) { return button.dataset.sessionUnreadId === focused; });
          focusUnasked(next || sessionsUnreadOnly);
        }
      }

      else if (msg.type === 'sessionGroupChanged') {
        sessionsGroups = msg.payload.groups || [];
        var groupFocus = document.activeElement?.dataset.sessionGroupId;
        var groupLists = [sessionsRows, sessionsSearchState?.rows ?? []];
        var movedIds = new Set(msg.payload.ids);
        for (var groupRows of groupLists) {
          for (var groupRow of groupRows) {
            if (groupRow.source === 'local' && movedIds.has(groupRow.id)) groupRow.groupId = msg.payload.groupId;
          }
        }
        if (sessionsSheet.hidden || sessionsSource !== 'local') return;
        var finishedSelection = sessionsSelecting &&
          selectedSessionIds.size === movedIds.size &&
          Array.from(movedIds).every(function(id) { return selectedSessionIds.has(id); });
        if (finishedSelection) {
          sessionsSelecting = false;
          clearSessionSelection();
        }
        updateSessionsGroupFilter();
        renderSessionsRows();
        if (finishedSelection) focusUnasked(selectSessions);
        if (groupFocus) {
          var nextGroup = Array.from(sessionsSheetList.querySelectorAll('[data-session-group-id]'))
            .find(function(button) { return button.dataset.sessionGroupId === groupFocus; });
          focusUnasked(nextGroup || sessionsGroupFilter);
        }
      }

      else if (msg.type === 'sessionGroupsChanged') {
        sessionsGroups = msg.payload.groups || [];
        var validGroups = new Set(sessionsGroups.map(function(group) { return group.id; }));
        for (var managedRows of [sessionsRows, sessionsSearchState?.rows ?? []]) {
          for (var managedRow of managedRows) {
            if (managedRow.groupId && !validGroups.has(managedRow.groupId)) managedRow.groupId = undefined;
          }
        }
        if (sessionsSheet.hidden || sessionsSource !== 'local') return;
        updateSessionsGroupFilter();
        renderSessionsRows();
        focusUnasked(manageSessionGroups.hidden ? sessionsUnreadOnly : manageSessionGroups);
      }

      else if (msg.type === 'slashCommands') {
        slashCommands = msg.payload.items || [];
        slashCommandsLoaded = true;
        if (slashMenu && slashMenu.classList.contains('open')) {
          var focusedRow = slashMenu.contains(document.activeElement) ? document.activeElement : null;
          var focusedName = focusedRow && focusedRow.querySelector('.slash-menu-item-name');
          renderSlashMenu(slashRenderFilter());
          if (focusedRow && document.hasFocus()) {
            focusMenuItem(slashMenu, Math.max(0, menuItemsOf(slashMenu).findIndex(function(row) {
              var rowName = row.querySelector('.slash-menu-item-name');
              return focusedName && rowName && rowName.textContent === focusedName.textContent;
            })));
          }
        }
      }

      else if (msg.type === 'signInPending') {
        var pendingPayload = msg.payload;
        signInPending = pendingPayload && typeof pendingPayload.verificationUrl === 'string'
          ? { userCode: typeof pendingPayload.userCode === 'string' ? pendingPayload.userCode : null, verificationUrl: pendingPayload.verificationUrl }
          : null;
        renderComposerSignIn();
      }

      else if (msg.type === 'showOnboarding') {
        // The card lives in the empty state. With a chat on screen, Show Getting
        // Started opens a new chat (the current one stays in history) and the
        // card is focused once that empty state mounts.
        var emptyNow = document.getElementById('emptyState');
        if (emptyNow && emptyNow.style.display !== 'none') {
          setOnboardingVisible(true, true);
        } else if (!streaming) {
          onboardingVisible = true;
          focusCardOnMount = true;
          startNewChat();
        }
      }

      else if (msg.type === 'hideOnboarding') {
        setOnboardingVisible(false);
      }

      else if (msg.type === 'sideQuestionDelta') {
        if (msg.payload.requestId === sideQuestionRequestId && sideQuestionAnswerEl) {
          sideQuestionContent += msg.payload.delta;
          renderAssistantInto(sideQuestionAnswerEl, sideQuestionContent);
        }
      }

      else if (msg.type === 'sideQuestionAnswer') {
        if (msg.payload.requestId === sideQuestionRequestId && sideQuestionAnswerEl) {
          if (msg.payload.error) {
            sideQuestionAnswerEl.classList.add('is-error');
            sideQuestionAnswerEl.textContent = msg.payload.error;
          } else {
            renderAssistantInto(sideQuestionAnswerEl, msg.payload.answer || sideQuestionContent);
          }
        }
      }

      else if (msg.type === 'fileSearchResults') {
        if (msg.payload.query === mentionQuery) showMentionResults(msg.payload.files);
      }

      else if (msg.type === 'composerDraft') {
        var expectedComposer = msg.payload.expectedComposer;
        if (expectedComposer && (
          expectedComposer.instance !== composerBinding.instance ||
          (expectedComposer.revision !== composerBinding.revision &&
            !(composerMove.from === expectedComposer.revision &&
              composerMove.to === composerBinding.revision)) ||
          expectedComposer.epoch !== sessionBinding.epoch
        )) return;
        const draftText = msg.payload.text || '';
        const draftReferences = (msg.payload.references || []).map(function(reference) {
          var range = reference.range;
          var endLine = range && range.endCharacter === 0 && range.endLine > range.startLine
            ? range.endLine
            : range ? range.endLine + 1 : 0;
          var suffix = range ? '#L' + (range.startLine + 1) + '-L' + endLine : '';
          return { token: '@' + reference.path + suffix, reference: reference };
        });
        const maySubmit = msg.payload.submit && (!expectedComposer || (
          pendingAttachmentCount === 0 && Object.keys(pendingAttachmentChips).length === 0
        ));
        const draftAdded = msg.payload.added || [];
        if (!maySubmit || !sendMessage(undefined, draftText, draftReferences, draftAdded)) {
          if (msg.payload.before === true && /^\\/\\S+ $/.test(draftText)) placeStarter(draftText, draftAdded);
          else addToComposer(draftText, draftReferences, msg.payload.before === true, draftAdded);
        }
        if (msg.payload.restored) focusUnasked(userInput);
        else userInput.focus();
      }

      else if (msg.type === 'composerThreadStarted') {
        showComposerDraft(msg.payload.threadId, true);
      }

      else if (msg.type === 'conversationLoaded') {
        cancelDictation();
        if (typeof msg.payload.threadId === 'string') showComposerDraft(msg.payload.threadId, false);
        closeSideQuestion();
        lastSendPayload = null;
        clearContextUsage();
        applyAuthoritativeSessionBoundary(msg.payload.trustMode, msg.payload.provider);
        invalidateAttachmentBatches();
        setHeaderTitle(msg.payload.title);
        clearApprovals();
        activeQueuedClientMessageId = null;
        removeTyping();
        setStreaming(false);
        showFollowUpStatus('', '', false);
        pendingAttachmentCount = 0;
        if (attachmentStrip) attachmentStrip.replaceChildren();
        renderAttachmentStrip();
        vscode.postMessage({ type: 'composerState', payload: composerSnapshot() });
        renderTranscript(msg.payload);
        renderSubagents(msg.payload.subagents);
        renderComposerSignIn();
        if (messagesEl.childElementCount === 0) {
          // A session the CLI created can resume with nothing to replay. An
          // empty panel says nothing; the empty state at least names the view.
          mountEmptyState();
          syncRecentChats();
        } else {
          emptyStateEl = null;
        }
        followTranscriptEnd(true);
      }

      else if (msg.type === 'transcriptRefreshed') {
        var undelivered = Array.prototype.filter.call(
          messagesEl.querySelectorAll('.message.user[data-client-message-id]'),
          function(message) {
            var state = message.getAttribute('data-delivery-state');
            return state === 'sending' || state === 'queued';
          }
        );
        renderTranscript(msg.payload.conversation);
        emptyStateEl = null;
        if (msg.payload.notice) addMessage('system', msg.payload.notice);
        for (var undeliveredIndex = 0; undeliveredIndex < undelivered.length; undeliveredIndex++) {
          messagesEl.appendChild(undelivered[undeliveredIndex]);
        }
        if (streaming) {
          dropStaleRetries();
          showTyping();
        }
        followTranscriptEnd();
      }

      else if (msg.type === 'reviewableTurns') {
        var savedReplies = new Map();
        messagesEl.querySelectorAll('.message.assistant[data-saved-turn-id]').forEach(function(reply) {
          savedReplies.set(reply.dataset.savedTurnId, reply);
        });
        msg.payload.turns.forEach(function(turn) {
          var reply = savedReplies.get(turn.turnId);
          if (reply && !reply.querySelector('.turn-changes')) {
            appendTurnChanges(reply, turn.turnId, turn.changedFiles, !streaming);
          }
        });
        followTranscriptEnd();
      }

      else if (msg.type === 'turnChangeCount') {
        messagesEl.querySelectorAll('.turn-changes').forEach(function(row) {
          if (row.dataset.turnId !== msg.payload.turnId) return;
          var summary = row.querySelector('.turn-changes__summary');
          var count = msg.payload.changedFiles;
          if (summary) summary.textContent = filesChangedText(count);
        });
      }

      else if (msg.type === 'turnFilesUndone') {
        markTurnUndone(msg.payload.turnId, msg.payload.partly);
      }

      else if (msg.type === 'turnFiles') {
        renderTurnFiles(msg.payload);
      }

      else if (msg.type === 'subagents') {
        renderSubagents(msg.payload.tasks);
      }

      else if (msg.type === 'recentConversations') {
        recentChats = msg.payload;
        syncRecentChats();
      }

      else if (msg.type === 'startSuggestions') {
        startSuggestions = msg.payload;
        syncStartSuggestions();
      }

      else if (msg.type === 'activeProject') {
        setActiveProject(msg.payload && msg.payload.name, msg.payload && msg.payload.paused);
      }

      else if (msg.type === 'conversationCleared') {
        setHeaderTitle('');
        closeSideQuestion();
        renderSubagents([]);
        lastSendPayload = null;
        turnSources = [];
        clearContextUsage();
        resetAuthoritativeSessionBoundary();
        invalidateAttachmentBatches();
        clearApprovals();
        messagesEl.innerHTML = '';
        activePlanCard = null;
        todoCard = null;
        mountEmptyState();
        syncRecentChats();
        followTranscriptEnd(true);
        streaming = false;
        currentAssistantEl = null;
        activeQueuedClientMessageId = null;
        toolCallStack = null;
        toolCallList = null;
        activityIcon = null;
        activityMeta = null;
        toolCallMap = {};
        progressMap = {};
        setStreaming(false);
        syncComposerAvailability();
        showFollowUpStatus('', '', false);
        pendingAttachmentCount = 0;
        if (attachmentStrip) attachmentStrip.replaceChildren();
        renderAttachmentStrip();
        vscode.postMessage({ type: 'composerState', payload: composerSnapshot() });
      }

      else if (msg.type === 'addUserMessage') {
        hideEmptyState();
        const addedMessage = addMessage('user', msg.payload.text);
        addedMessage.setAttribute('data-client-message-id', msg.payload.clientMessageId);
        addedMessage.setAttribute('data-delivery-state', streaming ? 'queued' : 'sending');
        if (!streaming) sendingClientMessageId = msg.payload.clientMessageId;
        lastSendPayload = {
          text: msg.payload.text,
          browseWeb: false,
          clientMessageId: msg.payload.clientMessageId,
          standalone: true
        };
        if (msg.payload.added) lastSendPayload.added = msg.payload.added;
      }

      else if (msg.type === 'turnEnded') {
        noteEndedTurn(msg.payload.turnId);
      }

      else if (msg.type === 'modeChanged') {
        activeMode = msg.payload.mode;
        activeEditAutomatically = msg.payload.editAutomatically === true;
        settingsRequireShellApproval = msg.payload.settingsRequireShellApproval === true;
        renderControlsSummary();
        renderPlanDecision();
      }

      else if (msg.type === 'effortChanged') {
        activeEffort = msg.payload.effort;
        activeSupportsEffort = Boolean(msg.payload.supportsEffort);
        activeEffortLevels = Array.isArray(msg.payload.efforts) ? msg.payload.efforts : null;
        renderControlsSummary();
      }

      else if (msg.type === 'usageMeter') {
        renderUsageMeter(msg.payload);
      }

      else if (msg.type === 'diffProposed') {
        settleApplyButton(
          L10N.applyReviewOpened,
          'Review the proposed change in ' + (msg.payload.filePath || 'the active editor') + '.'
        );
      }

      else if (msg.type === 'diffProposalFailed') {
        settleApplyButton(L10N.failed, msg.payload.message || L10N.couldNotOpenDiff);
      }

      else if (msg.type === 'contextMenuState') {
        var activeContextItem = plusMenu.contains(document.activeElement) ? document.activeElement : null;
        var stateItems = (msg.payload && msg.payload.items) || [];
        for (var si = 0; si < stateItems.length; si++) {
          var state = stateItems[si] || {};
          var button = document.querySelector('[data-context-kind="' + state.kind + '"]');
          if (!button) continue;
          button.disabled = !state.available;
          button.setAttribute('aria-disabled', String(!state.available));
          var description = button.querySelector('.plus-menu-description');
          if (description) description.textContent = state.detail || '';
        }
        if (activeContextItem && activeContextItem.disabled && document.hasFocus()) focusMenuItem(plusMenu, 0);
      }

      else if (msg.type === 'approvalRequested') {
        removeTyping();
        if (msg.payload.question) renderQuestionCard(msg.payload);
        else renderApprovalCard(msg.payload);
        // Anything the model says after this belongs below the card, not back
        // in the bubble it was writing before it asked.
        currentAssistantEl = null;
        accumulatedContent = '';
      }

      else if (msg.type === 'approvalResolved') {
        resolveApprovalCard(msg.payload.requestId, msg.payload.outcome, msg.payload.answer, msg.payload.reason);
      }

      else if (msg.type === 'approvalNotSent') {
        reopenApprovalCard(msg.payload.requestId);
      }

      else if (msg.type === 'editorContext') {
        renderEditorContext((msg.payload && msg.payload.chips) || []);
      }

      else if (msg.type === 'sentContext') {
        document.getElementById('storedTurnNotice')?.remove();
        removeUnfinishedTurn();
        leaveTodoCardBehind();
        const sentMessage = userMessageById(msg.payload.clientMessageId);
        if (sentMessage) {
          renderAcceptedContext(sentMessage, msg.payload.entries);
          followTranscriptEnd();
        }
      }

      else if (msg.type === 'contextAttached') {
        if (attachmentStrip) {
          var contextChip = makeAttachmentChip(msg.payload.name, '');
          contextChip.setAttribute('data-attachment-id', msg.payload.id);
          describeAttachmentLimit(contextChip, msg.payload.name, msg.payload.truncatedAt);
          attachmentStrip.appendChild(contextChip);
          pendingAttachmentCount++;
          renderAttachmentStrip();
        }
        saveComposerDraft();
      }

      else if (msg.type === 'attachFilesAck') {
        // The host accepted each file into its pending-attachment list.
        // Transition uploading chips → success (carrying the host id so the
        // X can truly remove the pending file), mark skipped → failed.
        var ack = msg.payload || { added: [], skipped: [] };
        pendingAttachmentCount += (ack.added || []).length;
        var skippedByName = {};
        for (var s = 0; s < (ack.skipped || []).length; s++) {
          skippedByName[(ack.skipped[s] || {}).name] = (ack.skipped[s] || {}).reason || 'failed';
        }
        var addedIdsByName = {};
        for (var a = 0; a < (ack.added || []).length; a++) {
          var addedEntry = ack.added[a] || {};
          if (!addedIdsByName[addedEntry.name]) addedIdsByName[addedEntry.name] = [];
          addedIdsByName[addedEntry.name].push(addedEntry);
        }
        var allChips = attachmentStrip ? attachmentStrip.querySelectorAll('.attachment-chip.uploading') : [];
        for (var c = 0; c < allChips.length; c++) {
          var chipEl = allChips[c];
          var nameEl = chipEl.querySelector('.attachment-chip__name');
          var attachName = chipEl.getAttribute('data-source-name') || (nameEl ? (nameEl.textContent || '') : '');
          if (skippedByName[attachName]) {
            chipEl.classList.remove('uploading');
            chipEl.classList.add('failed');
            if (nameEl) nameEl.textContent = attachName + ' (' + skippedByName[attachName] + ')';
          } else {
            chipEl.classList.remove('uploading');
            var idQueue = addedIdsByName[attachName];
            var addedAck = idQueue && idQueue.length > 0 ? idQueue.shift() : null;
            var attachId = addedAck ? addedAck.id : '';
            if (addedAck) describeAttachmentLimit(chipEl, attachName, addedAck.truncatedAt);
            if (attachId && chipEl.getAttribute('data-remove-requested') === '1') {
              // The user dismissed this chip while it was still uploading:
              // honour it now that the host id exists.
              vscode.postMessage({ type: 'removePendingAttachment', payload: { id: attachId } });
              if (pendingAttachmentCount > 0) pendingAttachmentCount--;
              chipEl.remove();
            } else if (attachId) {
              chipEl.setAttribute('data-attachment-id', attachId);
            }
          }
        }
        renderAttachmentStrip();
        vscode.postMessage({ type: 'composerState', payload: composerSnapshot() });
      }

      else if (msg.type === 'attachmentsConsumed') {
        consumeAttachments(msg.payload.ids || []);
        vscode.postMessage({ type: 'composerState', payload: composerSnapshot() });
      }

      else if (msg.type === 'attachmentsReleased') {
        releaseAttachments(msg.payload.ids || []);
        vscode.postMessage({ type: 'composerState', payload: composerSnapshot() });
      }

    });

    // ── @mention autocomplete ─────────────────────────────────────────────────
    function detectMention() {
      var val = userInput.value;
      var pos = userInput.selectionStart;
      var i = pos - 1;
      while (i >= 0 && val[i] !== '@' && val[i] !== ' ' && val[i] !== '\\n') { i--; }
      if (i >= 0 && val[i] === '@') {
        var query = val.substring(i + 1, pos);
        if (!/\\s/.test(query) && (query.length > 0 || i === 0 || /\\s/.test(val[i - 1]))) {
          mentionStart = i;
          mentionQuery = query;
          vscode.postMessage({ type: 'fileSearch', payload: { query: query } });
          return;
        }
      }
      hideMentionDropdown();
    }

    function hideMentionDropdown() {
      mentionDropdown.className = 'mention-dropdown';
      mentionDropdown.innerHTML = '';
      mentionIndex = -1;
      mentionStart = -1;
      mentionQuery = null;
      userInput.removeAttribute('aria-activedescendant');
    }

    function updateMentionSelection(items, nextIndex) {
      mentionIndex = nextIndex;
      for (var itemIndex = 0; itemIndex < items.length; itemIndex++) {
        var selected = itemIndex === mentionIndex;
        items[itemIndex].classList.toggle('selected', selected);
        items[itemIndex].setAttribute('aria-selected', String(selected));
      }
      var activeItem = items[mentionIndex];
      if (activeItem) {
        userInput.setAttribute('aria-activedescendant', activeItem.id);
        activeItem.scrollIntoView({ block: 'nearest' });
      }
    }

    function fillMentionItem(item, found) {
      var folder = found.path.slice(-1) === '/';
      var symbol = !folder && found.label.indexOf(found.path) !== 0;
      var icon = document.createElement('span');
      icon.className = 'codicon codicon-' + (folder ? 'folder' : symbol ? 'symbol-method' : 'file');
      icon.setAttribute('aria-hidden', 'true');
      var name = document.createElement('span');
      name.className = 'mention-item__name';
      var place = document.createElement('span');
      place.className = 'mention-item__place';
      if (symbol) {
        name.textContent = found.label.split(', ')[0];
        place.textContent = found.label.split(', ').slice(1).join(', ');
      } else {
        name.textContent = fileNameOf(found.path) + found.label.slice(found.path.length).replace(/, folder$/, '');
        place.textContent = folderOf(found.path);
      }
      item.title = found.label;
      item.append(icon, name, place);
    }

    function showMentionResults(files) {
      if (files.length === 0) { hideMentionDropdown(); return; }
      mentionDropdown.innerHTML = '';
      mentionIndex = 0;
      files.forEach(function(f, idx) {
        var item = document.createElement('div');
        item.className = 'mention-item' + (idx === 0 ? ' selected' : '');
        item.id = 'mention-option-' + idx;
        item.setAttribute('role', 'option');
        item.setAttribute('aria-selected', String(idx === 0));
        fillMentionItem(item, f);
        item._mentionReference = f;
        item.addEventListener('mousedown', function(e) {
          e.preventDefault();
          insertMention(f);
        });
        mentionDropdown.appendChild(item);
      });
      fitMenu(mentionDropdown);
      mentionDropdown.className = 'mention-dropdown visible';
      userInput.setAttribute('aria-activedescendant', 'mention-option-0');
    }

    function insertMention(file) {
      var val = userInput.value;
      if (mentionStart < 0 || mentionQuery === null
        || val.substring(mentionStart, userInput.selectionStart) !== '@' + mentionQuery) {
        hideMentionDropdown();
        return;
      }
      var before = val.substring(0, mentionStart);
      var after = val.substring(userInput.selectionStart);
      var referencedEndLine = file.range && file.range.endCharacter === 0 && file.range.endLine > file.range.startLine
        ? file.range.endLine
        : file.range ? file.range.endLine + 1 : 0;
      var lineSuffix = file.range
        ? '#L' + (file.range.startLine + 1) + '-L' + referencedEndLine
        : '';
      var token = '@' + file.path + lineSuffix;
      userInput.value = before + token + ' ' + after;
      syncSendState();
      pendingFileReferences.push({
        token: token,
        reference: { path: file.path, range: file.range }
      });
      saveComposerDraft();
      var newPos = mentionStart + token.length + 1;
      userInput.setSelectionRange(newPos, newPos);
      hideMentionDropdown();
      userInput.focus();
    }

    // ── Inline tool-call rendering (design-spec §4) ───────────────────────────
    var toolCallStack = null; // active .activity-group container
    var toolCallList = null;
    var activityIcon = null;
    var activityMeta = null;
    var toolCallMap = {}; // toolUseId → inline disclosure state
    var progressMap = {}; // progressId → inline disclosure state
    var toolCallStackHasError = false;

    function createChecklistCard(titleText, label) {
      var card = document.createElement('section');
      card.className = 'plan-card';
      card.setAttribute('aria-label', label);

      var header = document.createElement('div');
      header.className = 'plan-card__header';
      var icon = document.createElement('span');
      icon.className = 'codicon codicon-checklist';
      icon.setAttribute('aria-hidden', 'true');
      var title = document.createElement('h3');
      title.className = 'plan-card__title';
      title.textContent = titleText;
      var count = document.createElement('span');
      count.className = 'plan-card__count';
      header.appendChild(icon);
      header.appendChild(title);
      header.appendChild(count);

      var list = document.createElement('ol');
      list.className = 'plan-card__list';
      card.appendChild(header);
      card.appendChild(list);
      messagesEl.appendChild(card);
      return { card: card, header: header, count: count, list: list };
    }

    function fillChecklist(target, steps) {
      var completed = steps.filter(function(item) { return item.status === 'completed'; }).length;
      target.count.textContent = fillText(L10N.approvalPosition, { position: completed, count: steps.length });
      target.list.textContent = '';
      steps.forEach(function(item) {
        var row = document.createElement('li');
        var statusClass = item.status.replace('_', '-');
        row.className = 'plan-card__step plan-card__step--' + statusClass;
        var statusLabel = item.status === 'completed'
          ? 'Completed'
          : item.status === 'in_progress' ? 'In progress' : 'Pending';
        row.setAttribute('aria-label', statusLabel + ': ' + item.step);
        var status = document.createElement('span');
        status.className = 'plan-card__status';
        status.setAttribute('aria-hidden', 'true');
        status.classList.add('codicon', item.status === 'completed'
          ? 'codicon-pass-filled'
          : item.status === 'in_progress' ? 'codicon-loading' : 'codicon-circle-large-outline');
        var text = document.createElement('span');
        text.className = 'plan-card__step-text';
        text.textContent = item.step;
        row.appendChild(status);
        row.appendChild(text);
        target.list.appendChild(row);
      });
    }

    function upsertPlanCard(plan) {
      if (!activePlanCard) {
        activePlanCard = createChecklistCard('Plan', 'Current plan');
        var openDocument = document.createElement('button');
        openDocument.type = 'button';
        openDocument.className = 'message-action plan-card__open';
        openDocument.title = 'Open the plan as a document';
        openDocument.setAttribute('aria-label', 'Open the plan as a document');
        var openDocumentIcon = document.createElement('span');
        openDocumentIcon.className = 'codicon codicon-go-to-file';
        openDocumentIcon.setAttribute('aria-hidden', 'true');
        openDocument.appendChild(openDocumentIcon);
        openDocument.addEventListener('click', function() {
          vscode.postMessage({ type: 'openPlanDocument' });
        });
        activePlanCard.header.appendChild(openDocument);

        var explanation = document.createElement('p');
        explanation.className = 'plan-card__explanation';
        activePlanCard.card.insertBefore(explanation, activePlanCard.list);
        activePlanCard.explanation = explanation;
        var decision = document.createElement('div');
        decision.className = 'plan-card__decision';
        decision.hidden = true;
        activePlanCard.card.appendChild(decision);
        activePlanCard.decision = decision;
      }

      var steps = Array.isArray(plan.plan) ? plan.plan : [];
      activePlanCard.steps = steps.length;
      activePlanCard.decided = false;
      activePlanCard.revising = false;
      activePlanCard.feedback = '';
      activePlanCard.explanation.textContent = plan.explanation || '';
      activePlanCard.explanation.hidden = !plan.explanation;
      fillChecklist(activePlanCard, steps);
      if (steps.length === 0) {
        var empty = document.createElement('li');
        empty.className = 'plan-card__step';
        empty.textContent = 'No plan steps yet.';
        activePlanCard.list.appendChild(empty);
      }
      renderPlanDecision();
      followTranscriptEnd();
    }

    // A chat has one to-do list, so one card follows it from turn to turn.
    function upsertTodoCard(items) {
      if (items.length === 0) {
        if (todoCard) todoCard.card.remove();
        todoCard = null;
        return;
      }
      if (!todoCard) todoCard = createChecklistCard(L10N.todoList, L10N.todoList);
      else if (todoCard.fromEarlierTurn) messagesEl.appendChild(todoCard.card);
      todoCard.fromEarlierTurn = false;
      fillChecklist(todoCard, items);
      followTranscriptEnd();
    }

    function leaveTodoCardBehind() {
      if (todoCard) todoCard.fromEarlierTurn = true;
    }

    function planDecisionButton(label, primary, onClick) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'approval-card__action' + (primary ? ' approval-card__action--primary' : '');
      button.textContent = label;
      button.addEventListener('click', onClick);
      return button;
    }

    function renderPlanDecision() {
      if (!activePlanCard) return;
      var panel = activePlanCard.decision;
      var hadFocus = panel.contains(document.activeElement);
      var offered = !streaming && activeMode === 'plan' && activePlanCard.steps > 0 && !activePlanCard.decided;
      panel.hidden = !offered;
      panel.textContent = '';
      if (!offered) return;
      var planCard = activePlanCard;
      if (planCard.revising) {
        var feedback = document.createElement('textarea');
        feedback.className = 'approval-card__guidance';
        feedback.rows = 3;
        feedback.maxLength = 4000;
        feedback.placeholder = L10N.revisePlanPlaceholder;
        feedback.setAttribute('aria-label', L10N.revisePlanPlaceholder);
        feedback.value = planCard.feedback || '';
        var revisionActions = document.createElement('div');
        revisionActions.className = 'approval-card__actions';
        var send = planDecisionButton(L10N.sendRevision, true, function() {
          var text = feedback.value.trim();
          if (!text) { feedback.focus(); return; }
          planCard.feedback = text;
          planCard.decided = true;
          renderPlanDecision();
          vscode.postMessage({ type: 'planDecision', payload: { decision: 'reject', feedback: text } });
        });
        var cancel = planDecisionButton(L10N.cancelRevision, false, function() {
          planCard.revising = false;
          renderPlanDecision();
        });
        revisionActions.appendChild(send);
        revisionActions.appendChild(cancel);
        panel.appendChild(feedback);
        panel.appendChild(revisionActions);
        if (hadFocus || document.activeElement === document.body) focusUnasked(feedback);
        return;
      }
      var actions = document.createElement('div');
      actions.className = 'approval-card__actions';
      actions.appendChild(planDecisionButton(L10N.approvePlan, true, function() {
        planCard.decided = true;
        renderPlanDecision();
        vscode.postMessage({ type: 'planDecision', payload: { decision: 'approve' } });
      }));
      actions.appendChild(planDecisionButton(L10N.revisePlan, false, function() {
        planCard.revising = true;
        renderPlanDecision();
        planCard.decision.querySelector('textarea').focus();
      }));
      panel.appendChild(actions);
    }

    var TOOL_ICONS = {
      read_file: 'book', read_many_files: 'book', read: 'book', file_read: 'book', view_file: 'book',
      write_file: 'edit', write: 'edit', create_file: 'new-file', edit: 'edit', edit_file: 'edit',
      multiedit: 'edit', apply_patch: 'edit', notebook_edit: 'notebook',
      list_directory: 'folder', list_dir: 'folder', fs_list: 'folder', list_files: 'folder',
      search_files: 'search', grep_files: 'search', grep: 'search', glob: 'search', search: 'search',
      tool_search: 'search', web_search: 'globe', web_fetch: 'globe', fetch: 'globe', browser: 'globe',
      run_command: 'terminal', powershell: 'terminal', bash: 'terminal', shell: 'terminal',
      command_output: 'terminal', command_stop: 'terminal', generate_image: 'file-media',
      ask_user: 'comment-discussion', update_plan: 'tasklist', todo_read: 'tasklist', todo_write: 'tasklist',
      skill: 'library', memory: 'database', agent: 'agent', task: 'agent', spawn_teammate: 'agent',
      mcp: 'mcp', tool: 'tools',
    };
    var CATEGORY_ICONS = {
      'web-search': 'globe', 'web-fetch': 'globe', shell: 'terminal', 'code-execution': 'terminal',
      'computer-use': 'device-desktop', filesystem: 'file', skill: 'library', memory: 'database',
      mcp: 'mcp', connector: 'mcp', artifact: 'file-media',
    };
    // What a row starts with. A tool without a line here keeps its own name.
    var TOOL_VERBS = {
      read_file: L10N.toolRead, read_many_files: L10N.toolRead, read: L10N.toolRead,
      file_read: L10N.toolRead, view_file: L10N.toolRead,
      list_directory: L10N.toolList, list_dir: L10N.toolList, fs_list: L10N.toolList, list_files: L10N.toolList,
      search_files: L10N.toolSearch, grep_files: L10N.toolSearch, grep: L10N.toolSearch,
      glob: L10N.toolSearch, search: L10N.toolSearch,
      web_search: L10N.toolSearchWeb, web_fetch: L10N.toolOpenPage, fetch: L10N.toolOpenPage,
      run_command: L10N.toolRun, powershell: L10N.toolRun, bash: L10N.toolRun, shell: L10N.toolRun,
      skill: L10N.toolUseSkill,
    };

    function toolKey(name) {
      return String(name || '').toLowerCase().replace(/[- ]/g, '_');
    }

    function getToolIcon(name, category) {
      var key = toolKey(name);
      if (TOOL_ICONS[key]) return TOOL_ICONS[key];
      if (key.indexOf('git_') === 0) return 'source-control';
      if (key.indexOf('browser_') === 0) return 'globe';
      return CATEGORY_ICONS[category] || 'tools';
    }

    function getToolLabel(name) {
      var words = String(name || '').replace(/_/g, ' ').trim();
      return words.charAt(0).toUpperCase() + words.slice(1);
    }

    // A JSON dump escapes every newline inside a string value, which is what
    // turned a shell transcript into one \\n-ridden line. Values render as text.
    function formatToolPayload(value) {
      if (value === null || value === undefined) return '';
      if (typeof value === 'string') return value;
      if (typeof value !== 'object') return String(value);
      if (Array.isArray(value)) {
        try { return JSON.stringify(value, null, 2); }
        catch (_) { return String(value); }
      }
      var lines = [];
      var keys = Object.keys(value);
      for (var i = 0; i < keys.length; i++) {
        var entry = value[keys[i]];
        if (typeof entry === 'string') {
          lines.push(keys[i] + ':' + (entry.indexOf('\\n') === -1 ? ' ' + entry : '\\n' + entry));
          continue;
        }
        try { lines.push(keys[i] + ': ' + JSON.stringify(entry, null, 2)); }
        catch (_) { lines.push(keys[i] + ': ' + String(entry)); }
      }
      return lines.join('\\n');
    }

    var TOOL_COMMAND_NAMES = { run_command: 1, powershell: 1, bash: 1, shell: 1, terminal: 1 };
    var TOOL_READ_NAMES = { read_file: 1, read: 1, file_read: 1, view_file: 1 };
    var TOOL_WRITE_NAMES = ${JSON.stringify(Object.fromEntries(FILE_WRITE_TOOL_NAMES.map((name) => [name, 1])))};
    var TOOL_SNIPPET_LINES = 40;

    // The reply whose files are listed once the saved changes are read, a moment after it ended.
    var endedTurn = null;
    var LISTED_TURN_FILES = 6;

    function noteEndedTurn(turnId) {
      endedTurn = {
        id: turnId,
        el: currentAssistantEl,
        after: toolCallStack || messagesEl.lastElementChild
      };
    }

    function filesChangedText(count) {
      return pluralText(L10N.filesChanged, count);
    }

    function appendTurnChanges(container, turnId, count, offerUndo) {
      var box = document.createElement('div');
      box.className = 'turn-changes';
      box.dataset.turnId = turnId;
      var head = document.createElement('div');
      head.className = 'turn-changes__head';
      var summary = document.createElement('span');
      summary.className = 'turn-changes__summary';
      summary.textContent = filesChangedText(count);
      var review = document.createElement('button');
      review.type = 'button';
      review.className = 'turn-changes__review';
      review.textContent = L10N.reviewChanges;
      review.title = L10N.reviewChangesHint;
      review.addEventListener('click', function () {
        vscode.postMessage({ type: 'reviewTurnChanges', payload: { turnId: turnId } });
      });
      var undo = document.createElement('button');
      undo.type = 'button';
      undo.className = 'turn-changes__undo';
      undo.textContent = L10N.undoFiles;
      undo.title = L10N.undoFilesHint;
      undo.addEventListener('click', function () {
        vscode.postMessage({ type: 'undoTurnChanges', payload: { turnId: turnId } });
      });
      head.append(summary);
      if (offerUndo) head.append(undo);
      head.append(review);
      box.appendChild(head);
      dropEarlierUndo(box);
      container.appendChild(box);
      return box;
    }

    function keepFocusBeside(undo) {
      if (document.activeElement !== undo) return;
      undo.closest('.turn-changes__head').querySelector('.turn-changes__review').focus();
    }

    // Only the newest list offers it, and only while nothing runs.
    function dropEarlierUndo(newest) {
      messagesEl.querySelectorAll('.turn-changes__undo').forEach(function(button) {
        if (newest && newest.contains(button)) return;
        keepFocusBeside(button);
        button.remove();
      });
    }

    function markTurnUndone(turnId, partly) {
      messagesEl.querySelectorAll('.turn-changes').forEach(function(box) {
        if (box.dataset.turnId !== turnId) return;
        var undo = box.querySelector('.turn-changes__undo');
        if (!undo) return;
        var done = document.createElement('span');
        done.className = 'turn-changes__undone';
        done.setAttribute('role', 'status');
        done.textContent = partly ? L10N.filesPartlyUndone : L10N.filesUndone;
        keepFocusBeside(undo);
        undo.replaceWith(done);
      });
    }

    function turnChangesBox(turnId, count) {
      var boxes = messagesEl.querySelectorAll('.turn-changes');
      for (var i = 0; i < boxes.length; i++) {
        if (boxes[i].dataset.turnId === turnId) return boxes[i];
      }
      if (!endedTurn || endedTurn.id !== turnId) return null;
      // A list that comes late, while the next reply runs, is no longer the last word on its files.
      if (endedTurn.el) return appendTurnChanges(endedTurn.el, turnId, count, !streaming);
      var holder = document.createElement('div');
      var box = appendTurnChanges(holder, turnId, count, !streaming);
      if (endedTurn.after && endedTurn.after.isConnected) endedTurn.after.after(box);
      else messagesEl.appendChild(box);
      return box;
    }

    function turnFileRow(turnId, file) {
      var item = document.createElement('li');
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'change-file turn-changes__file';
      row.title = file.path;
      var icon = document.createElement('span');
      icon.className = 'codicon codicon-' +
        (file.status === 'added' ? 'new-file' : file.status === 'deleted' ? 'trash' : 'edit');
      icon.setAttribute('aria-hidden', 'true');
      var status = document.createElement('span');
      status.className = 'visually-hidden';
      status.textContent = file.status === 'added'
        ? L10N.fileAdded
        : file.status === 'deleted' ? L10N.fileDeleted : L10N.fileEdited;
      var name = document.createElement('span');
      name.className = 'change-file__name';
      name.textContent = file.name;
      row.append(icon, status, name);
      if (file.folder) {
        var folder = document.createElement('span');
        folder.className = 'change-file__folder';
        folder.textContent = file.folder;
        row.appendChild(folder);
      }
      if (!file.binary) row.appendChild(changeCounts(file));
      row.addEventListener('click', function() {
        vscode.postMessage({ type: 'reviewTurnChanges', payload: { turnId: turnId, path: file.path } });
      });
      item.appendChild(row);
      return item;
    }

    function renderTurnFiles(payload) {
      var count = payload.files.length + payload.more;
      var box = turnChangesBox(payload.turnId, count);
      if (!box) return;
      box.querySelector('.turn-changes__summary').textContent = filesChangedText(count);
      var head = box.querySelector('.turn-changes__head');
      var total = changeCounts(payload.files.reduce(function(sum, file) {
        return { added: sum.added + file.added, removed: sum.removed + file.removed };
      }, { added: 0, removed: 0 }));
      var earlierTotal = head.querySelector('.change-counts');
      if (earlierTotal) earlierTotal.remove();
      head.querySelector('.turn-changes__summary').after(total);
      var earlier = box.querySelector('.turn-changes__files');
      if (earlier) earlier.remove();
      var list = document.createElement('ul');
      list.className = 'turn-changes__files';
      payload.files.forEach(function(file, index) {
        var item = turnFileRow(payload.turnId, file);
        item.hidden = index >= LISTED_TURN_FILES;
        list.appendChild(item);
      });
      if (payload.files.length > LISTED_TURN_FILES) {
        var rest = document.createElement('li');
        var showAll = document.createElement('button');
        showAll.type = 'button';
        showAll.className = 'change-view__all';
        showAll.textContent = pluralText(L10N.showMoreFiles, payload.files.length - LISTED_TURN_FILES);
        showAll.addEventListener('click', function() {
          list.querySelectorAll('li[hidden]').forEach(function(item) { item.hidden = false; });
          var next = list.children[LISTED_TURN_FILES].querySelector('button');
          rest.remove();
          placeFocus(next);
        });
        rest.appendChild(showAll);
        list.appendChild(rest);
      }
      box.appendChild(list);
      followTranscriptEnd();
    }

    function toolKind(name, category) {
      var key = toolKey(name);
      if (TOOL_COMMAND_NAMES[key] || category === 'shell' || category === 'code-execution') {
        return 'command';
      }
      if (TOOL_READ_NAMES[key]) return 'read';
      if (TOOL_WRITE_NAMES[key]) return 'write';
      return 'other';
    }

    function fileNameOf(filePath) {
      return filePath.replace(/\\\\/g, '/').replace(/\\/+$/, '').split('/').pop() || filePath;
    }

    function folderOf(filePath) {
      var parts = filePath.replace(/\\\\/g, '/').replace(/\\/+$/, '').split('/');
      return parts.slice(0, -1).join('/');
    }

    // One row in the person's words: what it does, to what, and where that is.
    function describeTool(name, kind, input, summary, changes) {
      var filePath = toolArgument(input, ['path', 'file_path', 'filename']);
      var verb = TOOL_VERBS[toolKey(name)] || (kind === 'command' ? L10N.toolRun : getToolLabel(name));
      if (kind === 'write') {
        if (changes && changes.length > 1) {
          return { verb: L10N.toolEdit, target: pluralText(L10N.fileCount, changes.length), folder: '' };
        }
        var change = changes && changes[0];
        var target = change ? change.name : filePath ? fileNameOf(filePath) : summary;
        return {
          verb: change && change.status === 'created' ? L10N.toolCreate : L10N.toolEdit,
          target: target,
          folder: change ? change.folder : filePath ? folderOf(filePath) : '',
        };
      }
      if (kind === 'command') {
        var command = toolArgument(input, ['command', 'script']);
        return { verb: verb, target: (command || summary).trim().split('\\n')[0], folder: '', code: command !== '' };
      }
      if (kind === 'read' && filePath) {
        return { verb: verb, target: fileNameOf(filePath), folder: folderOf(filePath) };
      }
      return { verb: verb, target: summary || '', folder: '' };
    }

    function toolArgument(input, keys) {
      if (!input || typeof input !== 'object') return '';
      for (var i = 0; i < keys.length; i++) {
        var candidate = input[keys[i]];
        if (typeof candidate === 'string' && candidate !== '') return candidate;
      }
      return '';
    }

    function toolOutputText(output) {
      if (typeof output === 'string') return output;
      if (output && typeof output === 'object' && typeof output.text === 'string') return output.text;
      return formatToolPayload(output);
    }

    function splitExitCode(text) {
      var match = /^Exit code:\\s*(-?\\d+)\\r?\\n?/.exec(text || '');
      if (!match) return { code: null, body: text || '' };
      return { code: Number(match[1]), body: (text || '').slice(match[0].length) };
    }

    function snippetOf(text, limit) {
      var lines = String(text || '').split('\\n');
      if (lines.length <= limit) return { text: lines.join('\\n'), hidden: 0 };
      return { text: lines.slice(0, limit).join('\\n'), hidden: lines.length - limit };
    }

    function codeBlock(text) {
      var pre = document.createElement('pre');
      pre.className = 'tool-call__code';
      pre.textContent = text;
      return pre;
    }

    function renderToolResponse(row, output, isError) {
      var section = row.responseSection;
      var existingExit = section.querySelector('.tool-call__exit');
      if (existingExit) existingExit.remove();

      if (row.kind === 'command') {
        var split = splitExitCode(toolOutputText(output));
        row.responseEl.textContent = split.body;
        var exitEl = document.createElement('div');
        exitEl.className = 'tool-call__exit';
        var failed = split.code === null ? isError === true : split.code !== 0;
        exitEl.dataset.failed = failed ? '1' : '0';
        exitEl.textContent =
          split.code === null
            ? failed ? 'Command failed' : 'Command finished'
            : 'Exit status ' + split.code;
        section.appendChild(exitEl);
        return;
      }

      if (row.kind === 'read') {
        var snippet = snippetOf(toolOutputText(output), TOOL_SNIPPET_LINES);
        row.responseEl.textContent = snippet.text;
        if (snippet.hidden > 0) {
          var moreEl = document.createElement('div');
          moreEl.className = 'tool-call__exit';
          moreEl.dataset.failed = '0';
          moreEl.textContent = pluralText(L10N.moreLinesHidden, snippet.hidden);
          section.appendChild(moreEl);
        }
        return;
      }

      row.responseEl.textContent =
        row.kind === 'write' ? toolOutputText(output) : formatToolPayload(output);
    }

    function formatElapsedMs(value) {
      if (value < 1000) return value + ' ms';
      return (value / 1000).toFixed(value < 10000 ? 1 : 0) + ' s';
    }

    var ACTIVITY_COUNTS = { write: L10N.didEdit, command: L10N.didRun, read: L10N.didRead, search: L10N.didSearch };

    // "Edited 2 files, ran 1 command": the finished group in one line.
    function describeActivity() {
      var counts = { write: 0, command: 0, read: 0, search: 0 };
      var files = { write: {}, read: {} };
      toolCallList.querySelectorAll('.tool-call[data-did]:not(.tool-call--error):not(.tool-call--denied)').forEach(function(row) {
        var did = row.dataset.did;
        if (files[did] && row.dataset.path) {
          if (files[did][row.dataset.path]) return;
          files[did][row.dataset.path] = true;
        }
        counts[did] += Number(row.dataset.files || 1);
      });
      var parts = [];
      Object.keys(counts).forEach(function(did) {
        if (counts[did] > 0) parts.push(pluralText(ACTIVITY_COUNTS[did], counts[did]));
      });
      // Two facts read at a glance; a failure or a no is always one of the things said.
      parts = parts.slice(0, 2);
      var failed = toolCallList.querySelectorAll('.tool-call--error').length;
      if (failed > 0) parts.push(pluralText(L10N.didFail, failed));
      var denied = toolCallList.querySelectorAll('.tool-call--denied').length;
      if (denied > 0) parts.push(pluralText(L10N.didDeny, denied));
      var text = parts.join(L10N.listSeparator);
      return text.charAt(0).toUpperCase() + text.slice(1);
    }

    function nameActivity(title) {
      if (!toolCallStack) return;
      toolCallStack.querySelector('.activity-group__title').textContent =
        title || (approvalOrder.length > 0 ? L10N.activityWaiting : L10N.activityWorking);
    }

    function updateActivitySummary(latestSummary, terminal) {
      if (!toolCallStack || !activityMeta || !activityIcon || !toolCallList) return;
      // The turn's own "Working on your request" row is status, not an action.
      var ACTION_ROW = ':not([data-id="turn-work"])';
      var total = toolCallList.querySelectorAll('.tool-call' + ACTION_ROW).length;
      var running = toolCallList.querySelectorAll('.tool-call--pending' + ACTION_ROW).length;
      var errors = toolCallList.querySelectorAll('.tool-call--error' + ACTION_ROW).length;
      var denied = toolCallList.querySelectorAll('.tool-call--denied').length;
      var completed = Math.max(0, total - running - errors - denied);
      var parts = total > 0 || terminal ? [pluralText(L10N.actions, total)] : [];
      if (terminal) {
        parts.push(
          errors > 0
            ? pluralText(L10N.errors, errors)
            : toolCallStackHasError
              ? L10N.completedWithErrors
              : L10N.completed
        );
      } else {
        if (running > 0) parts.push(pluralText(L10N.runningCount, running));
        if (completed > 0) parts.push(pluralText(L10N.completedCount, completed));
        if (errors > 0) parts.push(pluralText(L10N.errors, errors));
        if (denied > 0) parts.push(pluralText(L10N.didDeny, denied));
      }
      // The counts are for a screen reader; what is seen while it works is the step itself.
      var countsText = parts.length ? parts.join(L10N.listSeparator) : L10N.starting;
      activityMeta.textContent = '';
      if (terminal || !latestSummary) {
        activityMeta.textContent = countsText;
      } else {
        var spoken = document.createElement('span');
        spoken.className = 'visually-hidden';
        spoken.textContent = countsText + ', ';
        activityMeta.append(spoken, latestSummary);
      }
      var status = terminal ? (errors > 0 || toolCallStackHasError ? 'error' : 'done') : 'working';
      toolCallStack.dataset.status = status;
      var described = terminal ? describeActivity() : '';
      if (described) toolCallStack.dataset.described = '';
      nameActivity(terminal ? described || L10N.activity : null);
      activityIcon.className = 'activity-group__icon codicon codicon-' +
        (status === 'error' ? 'error' : status === 'done' ? 'check' : 'loading');
    }

    function setActivityExpanded(group, expanded) {
      const summary = group.querySelector('.activity-group__summary');
      const body = group.querySelector('.activity-group__body');
      if (!expanded && body.contains(document.activeElement)) summary.focus({ preventScroll: true });
      group.classList.toggle('activity-group--collapsed', !expanded);
      summary.setAttribute('aria-expanded', String(expanded));
    }

    function setFocusView(enabled) {
      if (focusView === enabled) return;
      focusView = enabled;
      document.getElementById('toggleFocusView').setAttribute('aria-checked', String(enabled));
      messagesEl.querySelectorAll('.activity-group').forEach(function(group) {
        setActivityExpanded(group, !enabled && group.dataset.status === 'working');
      });
      followTranscriptEnd();
    }

    function ensureToolCallStack() {
      removeTyping();
      if (toolCallStack && toolCallList) return toolCallList;
      toolCallStackHasError = false;
      var stackEl = document.createElement('section');
      stackEl.className = 'activity-group tool-call-stack';
      stackEl.dataset.status = 'working';
      stackEl.setAttribute('aria-label', L10N.activity);

      var summaryButton = document.createElement('button');
      summaryButton.type = 'button';
      summaryButton.className = 'activity-group__summary';
      var iconEl = document.createElement('span');
      iconEl.className = 'activity-group__icon codicon codicon-loading';
      iconEl.setAttribute('aria-hidden', 'true');
      var titleEl = document.createElement('span');
      titleEl.className = 'activity-group__title';
      titleEl.textContent = L10N.activityWorking;
      var metaEl = document.createElement('span');
      metaEl.className = 'activity-group__meta';
      metaEl.textContent = L10N.starting;
      var chevronEl = document.createElement('span');
      chevronEl.className = 'activity-group__chevron codicon codicon-chevron-down';
      chevronEl.setAttribute('aria-hidden', 'true');
      summaryButton.appendChild(iconEl);
      summaryButton.appendChild(titleEl);
      summaryButton.appendChild(metaEl);
      summaryButton.appendChild(chevronEl);

      var listEl = document.createElement('div');
      listEl.className = 'activity-group__body';
      summaryButton.addEventListener('click', function() {
        setActivityExpanded(stackEl, summaryButton.getAttribute('aria-expanded') !== 'true');
      });
      stackEl.appendChild(summaryButton);
      stackEl.appendChild(listEl);
      setActivityExpanded(stackEl, !focusView);
      messagesEl.appendChild(stackEl);
      followTranscriptEnd();
      toolCallStack = stackEl;
      toolCallList = listEl;
      activityIcon = iconEl;
      activityMeta = metaEl;
      return listEl;
    }

    function openToolRow(row, open) {
      row.el.classList.toggle('tool-call--open', open);
      row.barEl.setAttribute('aria-expanded', String(open));
    }

    function settleToolIcon(row, failed) {
      row.iconEl.className = 'tool-call__icon codicon codicon-' + (failed ? 'error' : row.iconName);
    }

    function shortened(view) {
      var hidden = view.childNodes.length - 10;
      if (hidden <= 2) return null;
      view.classList.add('change-view--short');
      var all = document.createElement('button');
      all.type = 'button';
      all.className = 'change-view__all';
      all.textContent = pluralText(L10N.showMoreLines, hidden);
      all.addEventListener('click', function() {
        view.classList.remove('change-view--short');
        all.remove();
      });
      return all;
    }

    // The row of an edit: its counts on the line, its lines below.
    function showToolChanges(row, changes) {
      if (!changes || changes.length === 0) return;
      var words = describeTool(row.name, 'write', row.input, row.summaryText, changes);
      row.labelEl.textContent = words.verb;
      row.summaryEl.textContent = words.target;
      row.folderEl.textContent = words.folder;
      row.countsEl.textContent = '';
      row.countsEl.appendChild(changeCounts(changes.reduce(function(sum, change) {
        return { added: sum.added + change.added, removed: sum.removed + change.removed };
      }, { added: 0, removed: 0 })));
      row.el.dataset.path = changes[0].path;
      if (changes.length > 1) {
        row.el.dataset.files = String(changes.length);
        delete row.el.dataset.path;
      }
      row.showsChange = true;
      row.requestSection.className = 'tool-call__section tool-call__section--change';
      row.requestSection.textContent = '';
      changes.forEach(function(change) {
        if (changes.length > 1) {
          var file = document.createElement('div');
          file.className = 'change-file';
          var name = document.createElement('span');
          name.className = 'change-file__name';
          name.textContent = change.path;
          file.append(name, changeCounts(change));
          row.requestSection.appendChild(file);
        }
        var view = changeView(change);
        var all = shortened(view);
        row.requestSection.appendChild(view);
        if (all) row.requestSection.appendChild(all);
      });
    }

    function createToolCallEl(toolUseId, name, category, summary, input, changes) {
      var stack = ensureToolCallStack();
      var kind = toolKind(name, category);
      var filePath = toolArgument(input, ['path', 'file_path', 'filename']);
      var words = describeTool(name, kind, input, summary || '', changes);

      var wrapper = document.createElement('div');
      wrapper.className = 'tool-call tool-call--pending';
      wrapper.dataset.id = toolUseId;
      var did = kind === 'other' && getToolIcon(name, category) === 'search' ? 'search' : kind;
      if (did !== 'other') wrapper.dataset.did = did;
      if (filePath) wrapper.dataset.path = filePath;

      var line = document.createElement('div');
      line.className = 'tool-call__line';
      var bar = document.createElement('button');
      bar.type = 'button';
      bar.className = 'tool-call__bar';
      bar.setAttribute('aria-expanded', 'false');

      var iconEl = document.createElement('span');
      iconEl.className = 'tool-call__icon codicon codicon-' + getToolIcon(name, category);
      iconEl.setAttribute('aria-hidden', 'true');

      var labelEl = document.createElement('span');
      labelEl.className = 'tool-call__label';
      labelEl.textContent = words.verb;

      var summaryEl = document.createElement('span');
      summaryEl.className = 'tool-call__summary' + (words.code ? ' tool-call__summary--code' : '');
      summaryEl.textContent = words.target;
      if (filePath) summaryEl.title = filePath;

      var folderEl = document.createElement('span');
      folderEl.className = 'tool-call__folder';
      folderEl.textContent = words.folder;
      var countsEl = document.createElement('span');
      countsEl.className = 'tool-call__counts';
      var timeEl = document.createElement('span');
      timeEl.className = 'tool-call__time';

      var chevron = document.createElement('span');
      chevron.className = 'tool-call__chevron codicon codicon-chevron-right';
      chevron.setAttribute('aria-hidden', 'true');

      bar.append(iconEl, labelEl, summaryEl, folderEl, countsEl, timeEl, chevron);
      line.appendChild(bar);
      if (filePath && (kind === 'read' || kind === 'write')) {
        line.appendChild(kind === 'write'
          ? openInEditorButton(L10N.openInEditor, function() {
              vscode.postMessage({ type: 'openToolDiff', payload: { path: filePath } });
            })
          : openFileButton(filePath));
        line.lastChild.classList.add('tool-call__open');
      }

      var bodyEl = document.createElement('div');
      bodyEl.className = 'tool-call__body';

      var requestSection = document.createElement('div');
      requestSection.className = 'tool-call__section';
      if (kind === 'command') {
        requestSection.appendChild(codeBlock('$ ' + toolArgument(input, ['command', 'script'])));
      } else if (kind === 'write') {
        var content = toolArgument(input, ['content', 'contents', 'text']);
        if (content !== '') countsEl.textContent = pluralText(L10N.linesWritten, content.split('\\n').length);
        else if (!changes) requestSection.appendChild(codeBlock(formatToolPayload(input)));
      } else if (kind === 'other') {
        var requestLabel = document.createElement('div');
        requestLabel.className = 'tool-call__section-label';
        requestLabel.textContent = L10N.toolRequest;
        var requestEl = document.createElement('pre');
        requestEl.className = 'tool-call__payload';
        requestEl.textContent = formatToolPayload(input);
        requestSection.append(requestLabel, requestEl);
      }

      var responseSection = document.createElement('div');
      responseSection.className = 'tool-call__section';
      responseSection.style.display = 'none';
      if (kind === 'other') {
        var responseLabel = document.createElement('div');
        responseLabel.className = 'tool-call__section-label';
        responseLabel.textContent = L10N.toolResponse;
        responseSection.appendChild(responseLabel);
      }
      var responseEl = document.createElement('pre');
      responseEl.className = kind === 'other' ? 'tool-call__payload' : 'tool-call__code';
      responseSection.appendChild(responseEl);

      bodyEl.append(requestSection, responseSection);
      wrapper.append(line, bodyEl);

      stack.appendChild(wrapper);
      updateActivitySummary(summary || words.target || words.verb, false);
      followTranscriptEnd();

      var row = {
        el: wrapper,
        barEl: bar,
        iconEl: iconEl,
        iconName: getToolIcon(name, category),
        labelEl: labelEl,
        bodyEl: bodyEl,
        summaryEl: summaryEl,
        folderEl: folderEl,
        countsEl: countsEl,
        timeEl: timeEl,
        requestSection: requestSection,
        responseEl: responseEl,
        responseSection: responseSection,
        kind: kind,
        name: name,
        input: input,
        summaryText: summary || words.target || words.verb,
        // The runtime's own elapsed time starts before the question is
        // answered, so a one-millisecond command reads as the minutes a person
        // took to say yes. This clock starts when the tool can actually run.
        startedAt: Date.now()
      };
      bar.addEventListener('click', function() {
        openToolRow(row, !wrapper.classList.contains('tool-call--open'));
      });
      toolCallMap[toolUseId] = row;
      if (kind === 'write') showToolChanges(row, changes);
      return row;
    }

    function openFileButton(filePath) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'icon-btn';
      button.title = L10N.openFile;
      button.setAttribute('aria-label', L10N.openFile + ', ' + fileNameOf(filePath));
      var icon = document.createElement('span');
      icon.className = 'codicon codicon-go-to-file';
      icon.setAttribute('aria-hidden', 'true');
      button.appendChild(icon);
      button.addEventListener('click', function() {
        vscode.postMessage({ type: 'openPathReference', payload: { path: filePath } });
      });
      return button;
    }

    function offerMoveToBackground(toolUseId) {
      var row = toolCallMap[toolUseId];
      if (!row || !row.el.classList.contains('tool-call--pending')) return;
      if (row.moveButton) {
        row.moveButton.disabled = false;
        return;
      }
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'approval-card__action subagents__action';
      button.textContent = 'Run in background';
      button.setAttribute('aria-label', 'Run in background: ' + row.summaryEl.textContent);
      button.addEventListener('click', function () {
        button.disabled = true;
        vscode.postMessage({ type: 'moveToBackground', payload: { toolUseId: toolUseId } });
      });
      row.moveButton = button;
      row.barEl.after(button);
      syncMoveButtons();
      followTranscriptEnd();
    }

    // Nothing runs while an answer is awaited, so there is nothing to move.
    function syncMoveButtons() {
      var waiting = Object.keys(approvalCards).length > 0;
      var ids = Object.keys(toolCallMap);
      for (var i = 0; i < ids.length; i++) {
        var button = toolCallMap[ids[i]].moveButton;
        if (button) button.hidden = waiting;
      }
    }

    function removeMoveButton(row) {
      if (!row.moveButton) return;
      if (document.activeElement === row.moveButton) row.barEl.focus();
      row.moveButton.remove();
      row.moveButton = null;
    }

    function upsertProgressEl(progressId, summary, detail, status) {
      var existing = progressMap[progressId];
      if (!existing) {
        var stack = ensureToolCallStack();
        var wrapper = document.createElement('div');
        wrapper.className = 'tool-call progress-event';
        wrapper.dataset.id = progressId;

        var bar = document.createElement('button');
        bar.type = 'button';
        bar.className = 'tool-call__bar';
        bar.setAttribute('aria-expanded', 'false');

        var iconEl = document.createElement('span');
        iconEl.className = 'tool-call__icon codicon';
        iconEl.setAttribute('aria-hidden', 'true');

        var labelEl = document.createElement('span');
        labelEl.className = 'tool-call__label';

        var chevron = document.createElement('span');
        chevron.className = 'tool-call__chevron codicon codicon-chevron-right';

        var bodyEl = document.createElement('div');
        bodyEl.className = 'tool-call__body progress-event__body';

        bar.appendChild(iconEl);
        bar.appendChild(labelEl);
        bar.appendChild(chevron);
        wrapper.appendChild(bar);
        wrapper.appendChild(bodyEl);

        bar.addEventListener('click', function() {
          if (!bodyEl.textContent) return;
          var isOpen = wrapper.classList.contains('tool-call--open');
          wrapper.classList.toggle('tool-call--open', !isOpen);
          bar.setAttribute('aria-expanded', String(!isOpen));
        });

        stack.appendChild(wrapper);
        existing = progressMap[progressId] = {
          el: wrapper,
          barEl: bar,
          iconEl: iconEl,
          labelEl: labelEl,
          chevronEl: chevron,
          bodyEl: bodyEl
        };
      }

      existing.labelEl.textContent = summary;
      existing.bodyEl.textContent = detail || '';
      existing.chevronEl.style.display = detail ? '' : 'none';
      existing.el.classList.remove('tool-call--pending', 'tool-call--done', 'tool-call--error');
      existing.iconEl.className = 'tool-call__icon codicon';
      if (status === 'running') {
        existing.el.classList.add('tool-call--pending');
        existing.iconEl.classList.add('codicon-loading');
      } else if (status === 'failed') {
        toolCallStackHasError = true;
        existing.el.classList.add('tool-call--error');
        existing.iconEl.classList.add('codicon-error');
      } else {
        existing.el.classList.add('tool-call--done');
        existing.iconEl.classList.add('codicon-check');
      }
      updateActivitySummary(summary, false);
      followTranscriptEnd();
      return existing;
    }

    function finalizeToolCallStack() {
      if (!toolCallStack) return;
      // A plain answer ran no actions; its only row is the turn's own status,
      // and "1 action, Completed" would claim work that did not happen.
      if (
        toolCallList &&
        !toolCallStackHasError &&
        toolCallList.querySelectorAll('.tool-call:not([data-id="turn-work"])').length === 0 &&
        toolCallList.querySelectorAll('.tool-call--error').length === 0
      ) {
        toolCallList.querySelectorAll('.approval-note').forEach(function(note) {
          messagesEl.insertBefore(note, toolCallStack);
        });
        toolCallStack.remove();
        toolCallStack = null;
        toolCallList = null;
        activityIcon = null;
        activityMeta = null;
        toolCallMap = {};
        progressMap = {};
        return;
      }
      Object.keys(toolCallMap).forEach(function (id) { removeMoveButton(toolCallMap[id]); });
      if (!focusView) setActivityExpanded(toolCallStack, false);
      updateActivitySummary('', true);
      toolCallStack = null;
      toolCallList = null;
      activityIcon = null;
      activityMeta = null;
      toolCallMap = {};
      progressMap = {};
      toolCallStackHasError = false;
    }

    var emptyStateEl = document.getElementById('emptyState');
    const emptyStateTemplate = emptyStateEl.cloneNode(true);
    function hideEmptyState() {
      if (emptyStateEl) { emptyStateEl.style.display = 'none'; }
      renderComposerSignIn();
    }

    var recentChats = { conversations: [], total: 0 };
    var startSuggestions = { projects: [], skills: [], connectors: [] };

    function prefillComposer(text, added) {
      userInput.value = text;
      composerAdded = added || [];
      autoResize();
      saveComposerDraft();
      syncSendState();
      userInput.focus();
      userInput.setSelectionRange(text.length, text.length);
    }

    // What of the text the person did not write is given in the order it stands there.
    function addToComposer(text, references, before, added) {
      const written = userInput.value;
      if (written.trim() === '') {
        pendingFileReferences = [];
        composerAdded = added;
        userInput.value = text;
      } else if (before) {
        composerAdded = added.concat(composerAdded);
        userInput.value = text + (/\\s$/.test(text) ? '' : '\\n\\n') + written;
      } else {
        composerAdded = composerAdded.concat(added);
        userInput.value = written.replace(/\\s+$/, '') + '\\n\\n' + text;
      }
      references.forEach(function(reference) {
        if (!pendingFileReferences.some(function(ref) { return ref.token === reference.token; })) {
          pendingFileReferences.push(reference);
        }
      });
      autoResize();
      saveComposerDraft();
      syncSendState();
      userInput.setSelectionRange(userInput.value.length, userInput.value.length);
    }

    var placedStarter = '';
    function placeStarter(starter, added) {
      if (placedStarter && userInput.value.indexOf(placedStarter) === 0) {
        var othersAdded = composerAdded[0] === placedStarter ? composerAdded.slice(1) : composerAdded;
        prefillComposer(starter + userInput.value.slice(placedStarter.length), added.concat(othersAdded));
      } else {
        addToComposer(starter, [], true, added);
        userInput.focus();
      }
      placedStarter = starter;
    }

    function buildSuggestionRow(label, detail, onPick) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'recent-chat-row';
      row.title = detail || label;
      var title = document.createElement('span');
      title.className = 'recent-chat-title';
      title.textContent = label;
      row.appendChild(title);
      if (detail) {
        var sub = document.createElement('span');
        sub.className = 'recent-chat-age recent-chat-detail';
        sub.textContent = detail;
        row.appendChild(sub);
      }
      row.addEventListener('click', onPick);
      return row;
    }

    function appendSuggestionGroup(block, heading, rows) {
      if (rows.length === 0) return;
      var title = document.createElement('div');
      title.className = 'recent-chats-title';
      title.textContent = heading;
      block.appendChild(title);
      for (var i = 0; i < rows.length; i++) block.appendChild(rows[i]);
    }

    function syncStartSuggestions() {
      if (!emptyStateEl) return;
      var mounted = emptyStateEl.querySelector('.start-suggestions');
      if (mounted) mounted.parentNode.removeChild(mounted);
      var block = document.createElement('div');
      block.className = 'start-suggestions';
      appendSuggestionGroup(block, 'Projects', startSuggestions.projects.map(function (project) {
        return buildSuggestionRow(project.name, 'Use in this chat', function () {
          vscode.postMessage({ type: 'openSuggestedProject', payload: { projectId: project.id } });
        });
      }));
      appendSuggestionGroup(block, 'Skills', startSuggestions.skills.map(function (skill) {
        return buildSuggestionRow(skill.name, skill.description, function () {
          var useSkill = 'Use the ' + skill.name + ' skill to ';
          placeStarter(useSkill, [useSkill]);
        });
      }));
      appendSuggestionGroup(block, 'Connected apps', startSuggestions.connectors.map(function (connector) {
        return buildSuggestionRow(connector.name, 'Ask with it', function () {
          var useConnector = 'Using ' + connector.name + ', ';
          placeStarter(useConnector, [useConnector]);
        });
      }));
      emptyStateEl.classList.toggle(
        'empty-state--has-recents',
        Boolean(block.firstChild || emptyStateEl.querySelector('.recent-chats')),
      );
      if (!block.firstChild) return;
      emptyStateEl.appendChild(block);
    }

    function buildRecentChatRow(conversation) {
      var row = document.createElement('button');
      row.type = 'button';
      row.className = 'recent-chat-row';
      row.title = conversation.title;
      var title = document.createElement('span');
      title.className = 'recent-chat-title';
      title.textContent = conversation.title;
      var age = document.createElement('span');
      age.className = 'recent-chat-age';
      age.textContent = conversation.age;
      row.appendChild(title);
      row.appendChild(age);
      row.addEventListener('click', function() {
        vscode.postMessage({
          type: 'openRecentConversation',
          payload: { threadId: conversation.id },
        });
      });
      return row;
    }

    function syncRecentChats() {
      if (!emptyStateEl) return;
      var mounted = emptyStateEl.querySelector('.recent-chats');
      if (mounted) mounted.parentNode.removeChild(mounted);
      emptyStateEl.classList.toggle(
        'empty-state--has-recents',
        recentChats.conversations.length > 0 || Boolean(emptyStateEl.querySelector('.start-suggestions')),
      );
      if (recentChats.conversations.length === 0) return;
      var block = document.createElement('div');
      block.className = 'recent-chats';
      var heading = document.createElement('div');
      heading.className = 'recent-chats-title';
      heading.textContent = 'Recent chats';
      block.appendChild(heading);
      for (var i = 0; i < recentChats.conversations.length; i++) {
        block.appendChild(buildRecentChatRow(recentChats.conversations[i]));
      }
      if (recentChats.total > recentChats.conversations.length) {
        var viewAll = document.createElement('button');
        viewAll.type = 'button';
        viewAll.className = 'recent-chats-all';
        viewAll.textContent = 'View all (' + recentChats.total + ')';
        viewAll.setAttribute('aria-label', 'View all ' + recentChats.total + ' sessions');
        viewAll.addEventListener('click', function() {
          openSessionsSheet();
        });
        block.appendChild(viewAll);
      }
      var suggestions = emptyStateEl.querySelector('.start-suggestions');
      emptyStateEl.insertBefore(block, suggestions);
    }

    // ── Signal ready ──────────────────────────────────────────────────────────
    vscode.postMessage({ type: 'composerState', payload: composerSnapshot() });
    vscode.postMessage({ type: 'ready' });
  </script>
</body>
</html>`;
}
