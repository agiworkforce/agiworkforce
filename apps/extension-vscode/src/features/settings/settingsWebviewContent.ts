import * as vscode from 'vscode';
import { currentLocale } from '../../l10n';
import {
  EFFORT_LABEL,
  BILLING_PLAN_PRICING,
  getSurfaceCapabilityAvailability,
  isFreeBillingPlanTier,
  PRODUCT_NAMES,
  type DiscoverableSurfaceCapability,
} from '@agiworkforce/types';
import {
  DEVELOPER_AGENT_MODES,
  DEVELOPER_AGENT_MODE_LABELS,
  DEVELOPER_REASONING_EFFORTS,
} from '@agiworkforce/local-runtime-contract';
import { agiCornerCssVars, agiMotionCssVars, cssVarsToString } from '@agiworkforce/design-tokens';
import {
  LOADING_LOCAL_CAPABILITIES,
  type SettingsPanelState,
  type SettingsSection,
} from './settingsProtocol';

function serializeForInlineScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</gu, '\\u003c')
    .replace(/\u2028/gu, '\\u2028')
    .replace(/\u2029/gu, '\\u2029');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

const FREE_PLAN_TIERS = Object.keys(BILLING_PLAN_PRICING).filter(isFreeBillingPlanTier);

function selectOptions<Value extends string>(
  values: readonly Value[],
  labels: Readonly<Record<Value, string>>,
): string {
  return values
    .map((value) => `<option value="${value}">${escapeHtml(labels[value])}</option>`)
    .join('\n                ');
}

const AGENT_MODE_OPTIONS_HTML = selectOptions(DEVELOPER_AGENT_MODES, DEVELOPER_AGENT_MODE_LABELS);
const REASONING_EFFORT_OPTIONS_HTML = selectOptions(DEVELOPER_REASONING_EFFORTS, EFFORT_LABEL);

const VSCODE_DISCOVERABLE_CAPABILITIES: readonly DiscoverableSurfaceCapability[] = [
  'managed-plugins',
  'browser-control',
  'computer-use',
];

const LOCAL_CAPABILITY_TABS: readonly { section: SettingsSection; label: string }[] = [
  { section: 'plugins', label: 'Plugins' },
  { section: 'mcp', label: 'MCPs' },
  { section: 'skills', label: 'Skills' },
];

export function getSettingsWebviewContent(
  webview: vscode.Webview,
  nonce: string,
  initialState: SettingsPanelState,
  initialSection: SettingsSection,
  showDeveloperControls: boolean = false,
  extensionUri?: vscode.Uri,
): string {
  const markUri =
    extensionUri && typeof webview.asWebviewUri === 'function'
      ? escapeHtml(
          webview
            .asWebviewUri(vscode.Uri.joinPath(extensionUri, 'media', 'agi-symbol.png'))
            .toString(),
        )
      : '';
  const codiconCssUri =
    extensionUri && typeof webview.asWebviewUri === 'function'
      ? escapeHtml(
          webview
            .asWebviewUri(vscode.Uri.joinPath(extensionUri, 'out', 'codicons', 'codicon.css'))
            .toString(),
        )
      : '';
  const serializedState = serializeForInlineScript(initialState);
  const serializedSection = serializeForInlineScript(initialSection);
  const serializedFreePlanTiers = serializeForInlineScript(FREE_PLAN_TIERS);
  const serializedCapabilities = serializeForInlineScript(LOADING_LOCAL_CAPABILITIES);
  const capabilityAvailabilityRows = VSCODE_DISCOVERABLE_CAPABILITIES.map((capability) => {
    const presentation = getSurfaceCapabilityAvailability(capability, 'vscode');
    return `
              <div
                class="capability-availability-row${presentation.available ? '' : ' is-unavailable'}"
                data-capability-id="${escapeHtml(presentation.id)}"
                data-capability-available="${String(presentation.available)}"
                role="listitem"
              >
                <div class="capability-availability-copy">
                  <div class="capability-availability-heading">
                    <span class="capability-availability-name">${escapeHtml(presentation.label)}</span>
                    <span class="capability-availability-status">${escapeHtml(presentation.statusLabel)}</span>
                  </div>
                  <span class="setting-description">${escapeHtml(presentation.description)}</span>
                </div>
                <span class="surface-availability">${escapeHtml(presentation.tooltip)}</span>
              </div>`;
  }).join('');

  const capabilityTabs = `
          <nav class="capability-tabs" aria-label="Local capabilities">
${LOCAL_CAPABILITY_TABS.map(
  ({
    section,
    label,
  }) => `            <button class="capability-tab" type="button" data-capability-tab="${section}">
              ${label}<span class="capability-count" data-capability-count="${section}"></span>
            </button>`,
).join('\n')}
          </nav>`;

  return /* html */ `<!doctype html>
<html lang="${currentLocale()}">
  <head>
    <meta charset="UTF-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src ${webview.cspSource} 'nonce-${nonce}'; script-src 'nonce-${nonce}'; img-src ${webview.cspSource}; font-src ${webview.cspSource};"
    />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${escapeHtml(PRODUCT_NAMES.code)} Settings</title>
    ${codiconCssUri === '' ? '' : `<link rel="stylesheet" href="${codiconCssUri}" />`}
    <style nonce="${nonce}">
      :root {
        /* Some themes give quiet buttons no fill at all; ours stay solid in every one. */
        --quiet-button: color-mix(in srgb, var(--vscode-editor-foreground) 10%, var(--vscode-editor-background));
        --quiet-button-hover: color-mix(in srgb, var(--vscode-editor-foreground) 16%, var(--vscode-editor-background));
        color-scheme: light dark;
        font-family: var(--vscode-font-family, system-ui, sans-serif);
        font-size: var(--type-body-size);
        color: var(--vscode-foreground);
        background: var(--vscode-editor-background);
        --pressed: var(--vscode-toolbar-activeBackground, color-mix(in srgb, var(--vscode-foreground) 14%, transparent));
        ${cssVarsToString(agiCornerCssVars)}
        ${cssVarsToString(agiMotionCssVars)}
        --z-content: 1;
        --z-sticky: 2;
        --control-sm: 24px;
        --control-md: 28px;
        --control-lg: 32px;
        --field-inset: 18px;
        --field-block: 16px;
        --field-label-gap: 4px;
        --field-control-gap: 8px;
        --field-row-gap: 24px;
        --type-display-size: clamp(24px, 4vw, 32px);
        --type-display-height: 1.15;
        --type-h2-size: calc(var(--vscode-font-size, 13px) + 5px);
        --type-h2-height: 1.3;
        --type-title-size: calc(var(--vscode-font-size, 13px) + 1px);
        --type-title-height: 1.35;
        --type-body-size: var(--vscode-font-size, 13px);
        --type-body-height: 1.5;
        --type-body-small-size: max(12px, calc(var(--vscode-font-size, 13px) - 1px));
        --type-body-small-height: 1.5;
        --type-label-size: max(12px, calc(var(--vscode-font-size, 13px) - 1px));
        --type-label-height: 1.3;
        --type-caption-size: max(12px, calc(var(--vscode-font-size, 13px) - 1px));
        --type-caption-height: 1.4;
        --type-code-family: var(--vscode-editor-font-family, 'SF Mono', Menlo, Consolas, monospace);
        --type-code-size: max(12px, calc(var(--vscode-font-size, 13px) - 1px));
        --type-code-height: 1.5;
      }

      * {
        box-sizing: border-box;
      }

      [hidden] {
        display: none !important;
      }

      html,
      body {
        min-height: 100%;
        margin: 0;
        background: var(--vscode-editor-background);
      }

      button,
      input,
      select,
      textarea {
        font: inherit;
      }

      button,
      select,
      input,
      textarea {
        color: var(--vscode-input-foreground);
      }

      button:focus-visible,
      select:focus-visible,
      input:focus-visible,
      textarea:focus-visible {
        outline: 1px solid var(--vscode-focusBorder);
        outline-offset: 2px;
      }

      button:not(:disabled):active {
        background-image: linear-gradient(var(--pressed), var(--pressed));
      }

      .settings-shell {
        display: grid;
        grid-template-columns: minmax(176px, 208px) minmax(0, 1fr);
        min-height: 100vh;
      }

      .sidebar {
        position: sticky;
        top: 0;
        align-self: start;
        height: 100vh;
        padding: 26px 12px;
        border-right: 1px solid var(--vscode-panel-border);
        background: var(--vscode-editor-background);
        overflow-y: auto;
      }

      .brand {
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 0 8px 16px;
      }

      .brand-mark {
        display: block;
        width: 20px;
        height: 20px;
        flex: none;
        object-fit: contain;
      }

      .brand-copy {
        min-width: 0;
      }

      .brand-title {
        display: block;
        font-size: var(--type-title-size);
        line-height: var(--type-title-height);
        font-weight: 650;
      }

      .nav-rail {
        position: relative;
      }

      .nav {
        display: grid;
        gap: 16px;
      }

      .nav-overflow-button {
        display: none;
      }

      .nav-group {
        display: grid;
        gap: 3px;
      }

      .nav-group-label {
        margin: 0 10px 3px;
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-caption-size);
        line-height: var(--type-caption-height);
        font-weight: 600;
      }

      .nav-button {
        display: flex;
        align-items: center;
        gap: 9px;
        width: 100%;
        min-height: var(--control-lg);
        padding: 6px 10px;
        border: 0;
        border-radius: var(--corner-field);
        color: var(--vscode-sideBar-foreground);
        background: transparent;
        text-align: left;
        cursor: pointer;
      }

      .nav-button .codicon { flex-shrink: 0; font-size: 16px; }

      .nav-button:hover {
        background: var(--vscode-list-hoverBackground);
      }

      .nav-button[aria-current='page'] {
        color: var(--vscode-list-inactiveSelectionForeground, var(--vscode-editor-foreground));
        background: var(--vscode-list-inactiveSelectionBackground);
        font-weight: 600;
      }

      .sidebar-footer {
        margin-top: 22px;
        padding: 14px 8px 0;
        border-top: 1px solid var(--vscode-panel-border);
      }

      .raw-settings-button {
        width: 100%;
        padding: 7px 10px;
        border: 1px solid var(--vscode-contrastBorder, transparent);
        border-radius: var(--corner-control);
        color: var(--vscode-editor-foreground);
        background: var(--quiet-button);
        cursor: pointer;
      }

      .raw-settings-button:hover {
        background: var(--quiet-button-hover);
      }

      .content {
        width: min(100%, 980px);
        padding: 32px clamp(24px, 4vw, 56px) 64px;
      }

      .page-header {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 24px;
        margin-bottom: 26px;
      }

      .page-title {
        margin: 0;
        font-size: var(--type-display-size);
        line-height: var(--type-display-height);
        font-weight: 650;
        letter-spacing: -0.025em;
      }

      .page-description {
        max-width: 650px;
        margin: 9px 0 0;
        color: var(--vscode-descriptionForeground);
        line-height: var(--type-body-height);
      }

      .scope-stack {
        display: flex;
        flex-wrap: wrap;
        justify-content: flex-end;
        gap: 7px;
      }

      .pill {
        padding: 4px 8px;
        border: 1px solid var(--vscode-panel-border);
        border-radius: var(--corner-pill);
        color: var(--vscode-descriptionForeground);
        background: var(--vscode-editorWidget-background);
        font-size: var(--type-caption-size);
        line-height: var(--type-caption-height);
        white-space: nowrap;
      }

      .pill.warning {
        color: var(--vscode-inputValidation-warningForeground);
        border-color: var(--vscode-inputValidation-warningBorder);
        background: var(--vscode-inputValidation-warningBackground);
      }

      .status {
        margin: -10px 0 12px;
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-body-small-size);
        line-height: var(--type-body-small-height);
      }

      .status[data-kind='error'] {
        color: var(--vscode-errorForeground);
      }

      .plan-status {
        min-height: 0;
        margin: 0;
        padding: 0 18px 15px;
      }

      .usage-progress {
        position: relative;
        width: min(220px, 100%);
        height: 8px;
        overflow: hidden;
        border-radius: var(--corner-pill);
        background: var(--vscode-progressBar-background, color-mix(in srgb, var(--vscode-foreground) 16%, transparent));
      }

      .usage-progress > span {
        display: block;
        width: 0;
        height: 100%;
        border-radius: inherit;
        background: var(--vscode-button-background);
        transition: width var(--duration-quick) var(--curve-standard);
      }

      .usage-progress.is-warning > span {
        background: var(--vscode-editorWarning-foreground, var(--agi-vscode-warning));
      }

      .usage-window-list > .setting-row,
      .usage-credits-row {
        border-top: 1px solid var(--vscode-panel-border);
      }

      .usage-history-caption {
        margin: 0;
        padding: 12px 18px 4px;
        font-size: var(--type-label-size);
        line-height: var(--type-label-height);
        font-weight: 600;
      }

      .usage-history-list {
        margin: 0;
        padding: 0 18px 12px;
        list-style: none;
      }

      .usage-history-row {
        display: flex;
        justify-content: space-between;
        gap: 12px;
        padding: 6px 0;
        font-size: var(--type-caption-size);
        line-height: var(--type-caption-height);
      }

      .usage-history-row + .usage-history-row {
        border-top: 1px solid var(--vscode-panel-border);
      }

      .usage-history-row > span:first-child {
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .usage-history-value {
        color: var(--vscode-descriptionForeground);
        white-space: nowrap;
      }

      .status:empty { margin: 0; }

      .override-notice {
        margin-bottom: 18px;
        padding: 12px 14px;
        border: 1px solid var(--vscode-inputValidation-infoBorder);
        border-radius: var(--corner-control);
        background: var(--vscode-inputValidation-infoBackground);
        color: var(--vscode-inputValidation-infoForeground);
        line-height: var(--type-body-small-height);
      }

      .section[hidden] {
        display: none;
      }

      .section-heading {
        margin-bottom: 14px;
      }

      .section-heading h2 {
        margin: 0;
        font-size: var(--type-h2-size);
        line-height: var(--type-h2-height);
        font-weight: 650;
      }

      .section-heading p {
        margin: 6px 0 0;
        color: var(--vscode-descriptionForeground);
        line-height: var(--type-body-height);
      }

      .card {
        margin-bottom: 26px;
      }

      .diagnostic-card {
        border: 1px solid var(--vscode-panel-border);
        border-radius: var(--corner-field);
        background: var(--vscode-editorWidget-background);
      }

      .section {
        --field-inset: 0px;
      }

      .section .diagnostic-card {
        --field-inset: 18px;
      }

      .card-heading {
        padding: 0 var(--field-inset) 10px;
        border-bottom: 1px solid var(--vscode-panel-border);
      }

      .card-heading h3 {
        margin: 0;
        font-size: var(--type-body-size);
        line-height: var(--type-body-height);
        font-weight: 650;
      }

      .card-heading p {
        margin: 5px 0 0;
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-body-small-size);
        line-height: var(--type-body-small-height);
      }

      .diagnostic-card > summary {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 14px 18px;
        cursor: pointer;
        color: var(--vscode-editor-foreground);
        font-weight: 600;
        list-style: none;
      }

      .diagnostic-card > summary::-webkit-details-marker { display: none; }
      .diagnostic-card > summary::after {
        content: 'Show';
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-caption-size);
        line-height: var(--type-caption-height);
        font-weight: 400;
      }
      .diagnostic-card[open] > summary::after { content: 'Hide'; }
      .diagnostic-card[open] > summary { border-bottom: 1px solid var(--vscode-panel-border); }

      .setting-row {
        display: grid;
        /* 168px could not hold an input AND a button; 220px can. */
        grid-template-columns: minmax(0, 1fr) minmax(220px, 42%);
        align-items: center;
        /*
         * One right edge for every control in the second column.
         *
         * Controls are placed inconsistently: some wrapped in .control-stack
         * (which right-aligns via flex-end), some dropped straight into the grid
         * cell. A bare toggle or button in a cell aligns LEFT, a width:100% input
         * fills the cell, and a max-width input stops short, so toggles, number
         * inputs, selects and buttons each landed on a different edge inside the
         * same card. justify-items:end normalises them; the label column below
         * opts back out.
         */
        justify-items: end;
        gap: var(--field-row-gap);
        padding: var(--field-block) var(--field-inset);
      }

      /* The label column is text and must stay left-aligned and full-width. */
      .setting-row > *:first-child {
        justify-self: stretch;
      }

      .setting-row + .setting-row {
        border-top: 1px solid var(--vscode-panel-border);
      }

      .setting-name {
        display: block;
        font-weight: 600;
      }

      .setting-description {
        display: block;
        margin-top: var(--field-label-gap);
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-body-small-size);
        line-height: var(--type-body-small-height);
      }

      .setting-description.danger {
        /* Foreground, not a warning colour: host warning foregrounds fall under
           4.5:1 on light themes, and the line is only shown when it applies. */
        color: var(--vscode-foreground);
      }
      .setting-description[hidden] {
        display: none;
      }

      .control-stack {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: var(--field-control-gap);
        min-width: 0;
        width: 100%;
      }

      /*
       * An input sharing a stack with a button must take the remaining space, not
       * compete with it. width:100% on the input plus an intrinsic-width button
       * left Model preference about 103px wide, narrower than the model ids it
       * exists to display (including long catalog IDs), so the field truncated its
       * own value. min-width:0 is what allows the flex child to shrink at all.
       */
      .control-stack > .text-input,
      .control-stack > .select-input {
        flex: 1 1 auto;
        min-width: 0;
      }

      .control-stack > .secondary-button,
      .control-stack > .primary-button,
      .control-stack > .pill {
        flex-shrink: 0;
      }

      .text-input,
      .number-input,
      .select-input {
        width: 100%;
        min-height: var(--control-md);
        padding: 5px 8px;
        border: 1px solid var(--vscode-input-border, transparent);
        border-radius: var(--corner-compact);
        color: var(--vscode-input-foreground);
        background: var(--vscode-input-background);
      }

      .number-input {
        max-width: 130px;
      }

      .select-input {
        cursor: pointer;
      }

      .config-path {
        display: inline-block;
        margin-top: var(--field-control-gap);
        padding: 3px 6px;
        border-radius: var(--corner-compact);
        color: var(--vscode-textPreformat-foreground);
        background: var(--vscode-textPreformat-background);
        font-family: var(--type-code-family);
        font-size: var(--type-code-size);
        line-height: var(--type-code-height);
        word-break: break-all;
      }

      .instruction-editor {
        padding: var(--field-block) var(--field-inset);
      }

      .instruction-editor + .instruction-editor {
        border-top: 1px solid var(--vscode-panel-border);
      }

      .instruction-textarea {
        width: 100%;
        min-height: 132px;
        margin-top: var(--field-control-gap);
        padding: 9px 10px;
        resize: vertical;
        border: 1px solid var(--vscode-input-border, transparent);
        border-radius: var(--corner-control);
        color: var(--vscode-input-foreground);
        background: var(--vscode-input-background);
        line-height: var(--type-body-small-height);
      }

      .instruction-footer {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-top: var(--field-control-gap);
      }

      .character-count {
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-caption-size);
        line-height: var(--type-caption-height);
      }

      .instruction-preview {
        max-height: 260px;
        margin: 10px 0 0;
        padding: 12px;
        overflow: auto;
        border: 1px solid var(--vscode-panel-border);
        border-radius: var(--corner-control);
        color: var(--vscode-editor-foreground);
        background: var(--vscode-textCodeBlock-background);
        font-family: var(--type-code-family);
        font-size: var(--type-code-size);
        line-height: var(--type-code-height);
        white-space: pre-wrap;
        word-break: break-word;
      }

      .instruction-subheading {
        margin-top: 14px;
      }

      .instruction-sources {
        display: grid;
        gap: 7px;
        margin: 10px 0 0;
        padding: 0;
        list-style: none;
      }

      .instruction-source {
        display: flex;
        align-items: baseline;
        justify-content: space-between;
        gap: 14px;
        padding: 8px 10px;
        border: 1px solid var(--vscode-panel-border);
        border-radius: var(--corner-control);
      }

      .instruction-source span {
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-caption-size);
        line-height: var(--type-caption-height);
        /*
         * Left-aligned, not right. These are discovered FILE PATHS, which have no
         * spaces: right-aligning them made a long path wrap ragged-left and break
         * mid-segment, so the reader could not scan the directory structure. Paths
         * read left-to-right from the root; align them that way and break on the
         * separators instead.
         */
        text-align: left;
        word-break: break-word;
        overflow-wrap: anywhere;
      }

      .secondary-button,
      .primary-button {
        min-height: var(--control-md);
        padding: 5px 11px;
        border-radius: var(--corner-compact);
        white-space: nowrap;
        cursor: pointer;
      }

      .secondary-button {
        border: 1px solid var(--vscode-contrastBorder, transparent);
        color: var(--vscode-editor-foreground);
        background: var(--quiet-button);
      }

      .secondary-button:hover {
        background: var(--quiet-button-hover);
      }

      .primary-button {
        border: 1px solid var(--vscode-button-border, transparent);
        color: var(--vscode-button-foreground);
        background: var(--vscode-button-background);
      }

      .primary-button:hover {
        background: var(--vscode-button-hoverBackground);
      }

      .primary-button:disabled {
        background: var(--vscode-button-secondaryBackground);
        color: var(--vscode-disabledForeground, var(--vscode-descriptionForeground));
        cursor: not-allowed;
      }

      .toggle {
        position: relative;
        display: inline-flex;
        align-items: center;
        width: 38px;
        height: 22px;
        flex: 0 0 auto;
      }

      .toggle input {
        position: absolute;
        width: 1px;
        height: 1px;
        opacity: 0;
      }

      .toggle-track {
        width: 38px;
        height: 22px;
        border: 1px solid var(--vscode-checkbox-border, var(--vscode-panel-border));
        border-radius: var(--corner-pill);
        background: var(--vscode-checkbox-background);
        transition: background var(--duration-instant) var(--curve-standard),
          border-color var(--duration-instant) var(--curve-standard);
      }

      .toggle-track::after {
        content: '';
        position: absolute;
        top: 4px;
        left: 4px;
        width: 14px;
        height: 14px;
        border-radius: 50%;
        background: var(--vscode-checkbox-foreground);
        transition: transform var(--duration-instant) var(--curve-standard);
      }

      .toggle input:checked + .toggle-track {
        border-color: var(--vscode-button-background);
        background: var(--vscode-button-background);
      }

      .toggle input:checked + .toggle-track::after {
        transform: translateX(16px);
        background: var(--vscode-button-foreground);
      }

      .toggle input:focus-visible + .toggle-track {
        outline: 1px solid var(--vscode-focusBorder);
        outline-offset: 2px;
      }

      .account-summary,
      .empty-capability {
        padding: 20px 18px;
      }

      .account-line {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
      }

      .account-state {
        display: flex;
        align-items: center;
        gap: 9px;
        font-weight: 600;
      }

      .status-dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--vscode-descriptionForeground);
      }

      .status-dot.connected {
        background: var(--vscode-testing-iconPassed);
      }

      .empty-capability h3 {
        margin: 0;
        font-size: var(--type-title-size);
        line-height: var(--type-title-height);
      }

      .empty-capability p {
        max-width: 680px;
        margin: 7px 0 14px;
        color: var(--vscode-descriptionForeground);
        line-height: var(--type-body-height);
      }

      .setting-row + .empty-capability {
        border-top: 1px solid var(--vscode-panel-border);
      }

      .capability-availability-list {
        display: grid;
      }

      .capability-availability-row {
        display: grid;
        grid-template-columns: minmax(0, 1fr) minmax(140px, 30%);
        align-items: center;
        gap: 18px;
        min-height: 72px;
        padding: var(--field-block) var(--field-inset);
      }

      .capability-availability-row + .capability-availability-row {
        border-top: 1px solid var(--vscode-panel-border);
      }

      .capability-availability-row.is-unavailable .capability-availability-name {
        color: var(--vscode-disabledForeground, var(--vscode-descriptionForeground));
      }

      .capability-availability-copy {
        min-width: 0;
      }

      .capability-availability-heading {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        gap: 7px;
        margin-bottom: var(--field-label-gap);
      }

      .capability-availability-name {
        font-weight: 600;
      }

      .capability-availability-status {
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-caption-size);
        line-height: var(--type-caption-height);
      }

      .surface-availability {
        color: var(--vscode-descriptionForeground);
        font-size: var(--type-caption-size);
        line-height: var(--type-caption-height);
        text-align: right;
      }

      .data-flow { margin: 0 0 12px; display: grid; gap: 4px 0; }
      .data-flow dt { font-weight: 600; margin-top: 8px; }
      .data-flow dd { margin: 0; color: var(--vscode-descriptionForeground); }
      .action-row {
        display: flex;
        flex-wrap: wrap;
        gap: var(--field-control-gap);
      }

      .plan-actions {
        flex-wrap: wrap;
      }

      .override-notice-action {
        background: none;
        border: 0;
        padding: 0;
        font: inherit;
        color: var(--vscode-textLink-foreground);
        text-decoration: underline;
        cursor: pointer;
      }
      .override-notice-action:hover {
        color: var(--vscode-textLink-activeForeground);
      }

      .capability-tabs {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        margin-bottom: 22px;
      }

      .capability-tab {
        min-height: var(--control-lg);
        padding: 4px 12px;
        border: 0;
        border-radius: var(--corner-control);
        color: var(--vscode-descriptionForeground);
        background: transparent;
        font: inherit;
        cursor: pointer;
      }

      .capability-tab:hover {
        color: var(--vscode-foreground);
        background: var(--vscode-list-hoverBackground);
      }

      .capability-tab[aria-current='page'] {
        color: var(--vscode-foreground);
        background: var(--pressed);
      }

      .capability-tab:focus-visible,
      .icon-button:focus-visible {
        outline: 1px solid var(--vscode-focusBorder);
        outline-offset: 2px;
      }

      .capability-count {
        margin-left: 6px;
        color: var(--vscode-descriptionForeground);
      }

      .capability-count:empty {
        display: none;
      }

      .list-heading {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 10px;
      }

      .list-heading h3 {
        margin: 0;
        font-size: var(--type-title-size);
        line-height: var(--type-title-height);
        font-weight: 600;
      }

      .capability-group {
        margin-top: 24px;
      }

      .capability-list {
        display: grid;
      }

      .capability-row {
        display: flex;
        align-items: center;
        gap: 12px;
        min-height: 56px;
        padding: 10px var(--field-inset);
      }

      .capability-row + .capability-row {
        border-top: 1px solid var(--vscode-panel-border);
      }

      .capability-row-copy {
        flex: 1 1 auto;
        min-width: 0;
      }

      .capability-row-name {
        display: block;
        font-weight: 600;
        overflow-wrap: anywhere;
      }

      .capability-row-actions {
        display: flex;
        flex: 0 0 auto;
        align-items: center;
        gap: 10px;
      }

      .capability-list-note {
        padding: var(--field-block) var(--field-inset);
        color: var(--vscode-descriptionForeground);
        line-height: var(--type-body-height);
      }

      .icon-button {
        display: grid;
        place-items: center;
        width: var(--control-md);
        height: var(--control-md);
        padding: 0;
        border: 0;
        border-radius: var(--corner-compact);
        color: var(--vscode-icon-foreground, var(--vscode-foreground));
        background: transparent;
        cursor: pointer;
      }

      .icon-button:hover {
        background: var(--vscode-toolbar-hoverBackground, var(--vscode-list-hoverBackground));
      }

      .icon-button svg {
        width: 16px;
        height: 16px;
      }

      @media (max-width: 760px) {
        .settings-shell {
          display: block;
        }

        .sidebar {
          position: sticky;
          z-index: var(--z-sticky);
          height: auto;
          padding: 12px 14px 10px;
          border-right: 0;
          border-bottom: 1px solid var(--vscode-panel-border);
        }

        .brand {
          padding: 0 2px 10px;
        }

        .sidebar-footer {
          display: none;
        }

        .nav {
          display: flex;
          gap: 5px;
          overflow-x: auto;
          padding: 0 30px 2px;
          scroll-snap-type: x proximity;
          scrollbar-width: thin;
          scroll-behavior: smooth;
        }

        .nav-overflow-button {
          position: absolute;
          z-index: var(--z-content);
          top: 0;
          bottom: 2px;
          display: grid;
          place-items: center;
          width: var(--control-md);
          padding: 0;
          border: 1px solid var(--vscode-panel-border);
          border-radius: var(--corner-control);
          color: var(--vscode-sideBar-foreground);
          background: var(--vscode-editor-background);
          cursor: pointer;
        }

        .nav-overflow-button:hover {
          background: var(--vscode-list-hoverBackground);
        }

        .nav-overflow-button--back {
          left: 0;
        }

        .nav-overflow-button--forward {
          right: 0;
        }

        .nav-group {
          display: flex;
          flex: 0 0 auto;
          gap: 5px;
        }

        .nav-group-label { display: none; }

        .nav-button {
          scroll-snap-align: start;
        }

        .nav-button {
          width: auto;
          flex: 0 0 auto;
          white-space: nowrap;
        }

        .content {
          padding: 26px 18px 48px;
        }

        .capability-availability-row {
          grid-template-columns: minmax(0, 1fr);
          gap: 6px;
        }

        .surface-availability {
          text-align: left;
        }

        .page-header {
          display: block;
        }

        .scope-stack {
          justify-content: flex-start;
          margin-top: 14px;
        }

        .setting-row {
          grid-template-columns: 1fr;
          gap: 11px;
        }

        .control-stack {
          justify-content: flex-start;
        }

        .plan-actions {
          justify-content: flex-start;
        }

        .number-input {
          max-width: none;
        }
      }

      @media (forced-colors: active) {
        button:focus-visible,
        select:focus-visible,
        input:focus-visible,
        textarea:focus-visible,
        .toggle input:focus-visible + .toggle-track {
          outline: 2px solid Highlight;
        }

        .card,
        .pill,
        .override-notice,
        .text-input,
        .number-input,
        .select-input,
        .instruction-textarea,
        .instruction-preview,
        .instruction-source,
        .secondary-button,
        .primary-button,
        .raw-settings-button,
        .toggle-track {
          border-color: CanvasText;
        }

        .nav-button[aria-current='page'],
        .capability-tab[aria-current='page'] {
          color: HighlightText;
          background: Highlight;
        }

        .primary-button,
        .toggle input:checked + .toggle-track,
        .usage-progress > span,
        .status-dot.connected {
          color: HighlightText;
          background: Highlight;
        }

        .usage-progress {
          border: 1px solid CanvasText;
          background: Canvas;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        *,
        *::before,
        *::after {
          scroll-behavior: auto !important;
          transition-duration: 0.01ms !important;
        }
      }
    </style>
  </head>
  <body>
    <div class="settings-shell">
      <aside class="sidebar" aria-label="Settings navigation">
        <div class="brand">
          ${markUri ? `<img class="brand-mark" src="${markUri}" alt="" width="20" height="20" />` : ''}
          <span class="brand-title">${escapeHtml(PRODUCT_NAMES.code)} Settings</span>
        </div>
        <div class="nav-rail">
        <nav class="nav" id="settingsNav" aria-label="Settings sections">
          <div class="nav-group" role="group" aria-labelledby="nav-workspace-label">
            <span class="nav-group-label" id="nav-workspace-label">Workspace</span>
            <button class="nav-button" type="button" data-section="general"><span class="codicon codicon-settings" aria-hidden="true"></span>General</button>
            <button class="nav-button" type="button" data-section="configuration"><span class="codicon codicon-terminal" aria-hidden="true"></span>Runtime</button>
            <button class="nav-button" type="button" data-section="personalization"><span class="codicon codicon-note" aria-hidden="true"></span>Instructions &amp; editor</button>
            <button class="nav-button" type="button" data-section="usage"><span class="codicon codicon-graph" aria-hidden="true"></span>Usage &amp; billing</button>
          </div>
          <div class="nav-group" role="group" aria-labelledby="nav-integrations-label">
            <span class="nav-group-label" id="nav-integrations-label">Integrations</span>
            <button class="nav-button" type="button" data-section="mcp"><span class="codicon codicon-mcp" aria-hidden="true"></span>MCP servers</button>
            <button class="nav-button" type="button" data-section="hooks"><span class="codicon codicon-symbol-event" aria-hidden="true"></span>Hooks</button>
            <button class="nav-button" type="button" data-section="plugins"><span class="codicon codicon-extensions" aria-hidden="true"></span>Plugins</button>
            <button class="nav-button" type="button" data-section="skills"><span class="codicon codicon-library" aria-hidden="true"></span>Skills</button>
          </div>
          <div class="nav-group" role="group" aria-labelledby="nav-account-label">
            <span class="nav-group-label" id="nav-account-label">Account</span>
            <button class="nav-button" type="button" data-section="account"><span class="codicon codicon-account" aria-hidden="true"></span>Cloud account</button>
          </div>
        </nav>
        <button
          class="nav-overflow-button nav-overflow-button--back"
          id="navScrollBack"
          type="button"
          aria-label="Show previous settings sections"
          aria-controls="settingsNav"
          hidden
        ><span aria-hidden="true">‹</span></button>
        <button
          class="nav-overflow-button nav-overflow-button--forward"
          id="navScrollForward"
          type="button"
          aria-label="Show more settings sections"
          aria-controls="settingsNav"
          hidden
        ><span aria-hidden="true">›</span></button>
        </div>
        <div class="sidebar-footer">
          <button
            class="raw-settings-button"
            type="button"
            data-command="openRawSettings"
          >
            Open VS Code settings
          </button>
        </div>
      </aside>

      <main class="content">
        <header class="page-header">
          <div>
            <h1 class="page-title" id="pageTitle" tabindex="-1">Settings</h1>
            <p class="page-description" id="pageDescription">
              Configure how AGI works in VS Code. Changes are stored in your VS Code user settings.
            </p>
          </div>
          <div class="scope-stack" role="group" aria-label="Configuration scope">
            <span class="pill" id="trustPill" hidden>Trusted workspace</span>
          </div>
        </header>

        <div class="status" id="status" role="status" aria-live="polite"></div>
        <div class="override-notice" id="overrideNotice" hidden></div>

        <section class="section" id="section-general" data-settings-section="general">
          <div class="card">
            <div class="card-heading">
              <h3>Model and reasoning</h3>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-model">Model preference</label>
                <span class="setting-description">
                  Auto chooses a model for the current session. Cloud model availability depends on your plan.
                </span>
              </div>
              <div class="control-stack">
                <input
                  class="text-input"
                  id="setting-model"
                  data-setting="model"
                  data-kind="string"
                  type="text"
                  readonly
                  aria-readonly="true"
                  autocomplete="off"
                  spellcheck="false"
                />
                <button class="secondary-button" type="button" data-command="selectModel">
                  Choose
                </button>
              </div>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-agent-mode">Approval mode</label>
                <span class="setting-description">
                  What the agent may do without asking you first, for new chats.
                </span>
                <span class="setting-description danger" id="agent-mode-bypass-note" hidden>
                  ${escapeHtml(DEVELOPER_AGENT_MODE_LABELS.bypass)} requires a separate risk confirmation before it can activate.
                </span>
              </div>
              <select
                class="select-input"
                id="setting-agent-mode"
                data-setting="agent.mode"
                data-kind="string"
              >
                ${AGENT_MODE_OPTIONS_HTML}
              </select>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-agent-effort">Reasoning effort</label>
                <span class="setting-description">
                  Used only by providers that expose an explicit reasoning-effort control.
                </span>
              </div>
              <select
                class="select-input"
                id="setting-agent-effort"
                data-setting="agent.effort"
                data-kind="string"
              >
                ${REASONING_EFFORT_OPTIONS_HTML}
              </select>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-agent-thinking">Extended thinking</label>
                <span class="setting-description">
                  Lets the editor helpers (Explain, Fix, completions) think longer where the model supports it. It does not change where chats run.
                </span>
              </div>
              <label class="toggle" title="Extended thinking">
                <input
                  id="setting-agent-thinking"
                  data-setting="agent.thinking"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-require-shell-approval">Ask before every command</label>
                <span class="setting-description">
                  Ask before every shell command in new turns, including commands classified as safe. Ordinary edits still run automatically in Edit and run. Bypass permissions remains an explicit exception. Requires a compatible AGI CLI.
                </span>
              </div>
              <label class="toggle" title="Ask before every command">
                <input
                  id="setting-require-shell-approval"
                  data-setting="agent.requireShellApproval"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Session behavior</h3>
              <p>Defaults for new chats in this workspace.</p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-follow-up-behavior">Sending while a response runs</label>
                <span class="setting-description">
                  Queue starts a new turn after the current response. Steer adds the message to the current turn. Cmd/Ctrl+Enter uses the other behavior once, or Cmd/Ctrl+Shift+Enter when Cmd/Ctrl+Enter sends.
                </span>
              </div>
              <select
                class="select-input"
                id="setting-follow-up-behavior"
                data-setting="composer.followUpBehavior"
                data-kind="string"
              >
                <option value="queue">Queue next turn</option>
                <option value="steer">Steer current turn</option>
              </select>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-enter-behavior">Send key</label>
                <span class="setting-description">
                  Which key sends a prompt. The other keys add a line.
                </span>
              </div>
              <select
                class="select-input"
                id="setting-enter-behavior"
                data-setting="composer.enterBehavior"
                data-kind="string"
              >
                <option value="enter">Enter</option>
                <option value="modifierIfMultiline">Enter, or Cmd/Ctrl+Enter with several lines</option>
                <option value="modifier">Cmd/Ctrl+Enter</option>
              </select>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-escape-stops">Escape stops response</label>
                <span class="setting-description">Stop the active turn from the composer when no menu is open.</span>
              </div>
              <label class="toggle" title="Escape stops response">
                <input id="setting-escape-stops" data-setting="composer.escapeStops" data-kind="boolean" type="checkbox" />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-focus-view">Focus view</label>
                <span class="setting-description">Keep tool activity collapsed until you open it. Plans, approvals, and questions stay visible.</span>
              </div>
              <label class="toggle">
                <input id="setting-focus-view" data-setting="chat.focusView" data-kind="boolean" type="checkbox" />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-continue-after-reload">Continue after a reload</label>
                <span class="setting-description">Go on with a response that a window reload cut off. The chat waits with Retry instead if you stopped it, if it waited for your approval, in Bypass mode, if another account is signed in, or if the window was closed for more than two minutes.</span>
              </div>
              <label class="toggle">
                <input id="setting-continue-after-reload" data-setting="continueAfterReload" data-kind="boolean" type="checkbox" />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-context-lines">Context lines</label>
                <span class="setting-description">
                  Surrounding editor lines included with cloud-backed utility requests.
                </span>
              </div>
              <input
                class="number-input"
                id="setting-context-lines"
                data-setting="contextLines"
                data-kind="number"
                type="number"
                min="0"
                max="500"
                step="1"
              />
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-context-warning-percent">Context warning</label>
                <span class="setting-description">
                  Warn when chat context reaches this percentage of the model's context window. Set to 0 to turn off the warning.
                </span>
              </div>
              <input
                class="number-input"
                id="setting-context-warning-percent"
                data-setting="context.warningPercent"
                data-kind="number"
                type="number"
                min="0"
                max="100"
                step="1"
              />
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-archive-inactive-days">Archive inactive sessions</label>
                <span class="setting-description">
                  Archive closed Local sessions after this many inactive days. Set to 0 to keep the feature off. Unread and grouped sessions stay in the Local list. Requires a CLI that supports inactivity checks.
                </span>
              </div>
              <input
                class="number-input"
                id="setting-archive-inactive-days"
                data-setting="archiveInactiveSessionsDays"
                data-kind="number"
                type="number"
                min="0"
                max="365"
                step="1"
              />
            </div>
          </div>
        </section>

        <section
          class="section"
          id="section-configuration"
          data-settings-section="configuration"
          hidden
        >
          <div class="card">
            <div class="card-heading">
              <h3>AGI CLI</h3>
              <p>Chats in this workspace run through the AGI CLI on this computer. Local models stay on this device, your own provider key sends straight to that provider, and AGI Cloud is used only when you choose it.</p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-cli-path">AGI CLI path</label>
                <span class="setting-description">
                  Executable used to start the local <code>app-server</code>. Existing runtimes restart after a change.
                </span>
              </div>
              <input
                class="text-input"
                id="setting-cli-path"
                data-setting="cliPath"
                data-kind="string"
                type="text"
                autocomplete="off"
                spellcheck="false"
              />
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-chat-location">Open chat in</label>
                <span class="setting-description">Choose where Open Chat opens when terminal mode is off.</span>
              </div>
              <select class="select-input" id="setting-chat-location" data-setting="chatLocation" data-kind="string">
                <option value="sidebar">Sidebar</option>
                <option value="editor">Editor tab</option>
              </select>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-lock-chat-groups">Lock chat editor groups</label>
                <span class="setting-description">Keep dedicated AGI Chat tabs together so regular files open in another editor group.</span>
              </div>
              <label class="toggle" title="Lock chat editor groups">
                <input id="setting-lock-chat-groups" data-setting="chat.lockEditorGroups" data-kind="boolean" type="checkbox" />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-use-terminal">Use terminal</label>
                <span class="setting-description">Open the AGI CLI in the integrated terminal instead of the native UI.</span>
              </div>
              <label class="toggle" title="Use terminal">
                <input
                  id="setting-use-terminal"
                  data-setting="useTerminal"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-python-environment">Use the selected Python environment</label>
                <span class="setting-description">Activate the workspace's Python environment in new AGI terminals. Requires the Python Environments extension.</span>
              </div>
              <label class="toggle" title="Use the selected Python environment">
                <input id="setting-python-environment" data-setting="terminal.usePythonEnvironment" data-kind="boolean" type="checkbox" />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="empty-capability">
              <h3>Agent configuration file</h3>
              <p>
                The CLI reads this host-local TOML file when a workspace runtime starts. Existing
                developer sessions keep their current process until you restart the local runtime.
              </p>
              <code class="config-path" id="agentConfigPath">~/.agiworkforce/config.toml</code>
              <div class="action-row">
                <button class="primary-button" type="button" data-command="openAgentConfig">
                  Open config.toml
                </button>
                <button class="secondary-button" type="button" data-command="restartLocalRuntime">
                  Restart local runtime
                </button>
                <button class="secondary-button" type="button" data-command="openConfigDocs">
                  Configuration docs
                </button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Where your data goes</h3>
              <p>Each way of running AGI in VS Code keeps and sends your work differently.</p>
            </div>
            <dl class="data-flow">
              <dt>Local models</dt>
              <dd>Ollama and LM Studio run on this computer. Prompts, files and answers stay here.</dd>
              <dt>Your own provider key</dt>
              <dd>Requests go from the AGI CLI straight to that provider, under its terms. AGI Cloud does not see them.</dd>
              <dt>AGI Cloud</dt>
              <dd>Requests are processed on AGI servers and sent to the provider that serves the model you picked. We do not train AGI-owned models on your prompts, responses or files. Provider handling follows each provider&rsquo;s terms; on the Free plan the free models&rsquo; providers may train on what you send unless you choose models that do not.</dd>
              <dt>Session history</dt>
              <dd>Developer sessions are saved by the AGI CLI on this computer. They are not uploaded to your account; delete them from Sessions.</dd>
              <dt>Memory</dt>
              <dd>Memory facts live in your AGI Cloud account, shared with the web app, the CLI and mobile, and are sent with turns only while memory is on.</dd>
            </dl>
            <div class="action-row">
              <button class="secondary-button" type="button" data-command="openPrivacySettings">
                Privacy settings
              </button>
              <button class="secondary-button" type="button" data-command="openMemory">
                Memory
              </button>
              <button class="secondary-button" type="button" data-command="openSubprocessors">
                Who processes AGI Cloud requests
              </button>
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Cloud-backed editor utilities</h3>
              <p>These settings do not move local chat history into Web, Mobile, or Desktop chat.</p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-api-endpoint">API endpoint</label>
                <span class="setting-description">
                  The AGI Cloud server this editor uses for sign-in, your account and the cloud editor utilities. Only your own user settings can change it.
                </span>
              </div>
              <input
                class="text-input"
                id="setting-api-endpoint"
                data-setting="apiEndpoint"
                data-kind="string"
                type="url"
                autocomplete="off"
                spellcheck="false"
              />
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-auto-apply">Auto-apply fixes</label>
                <span class="setting-description danger">
                  Applies AI-suggested fixes without opening a review diff. Leave off for review-first workflows.
                </span>
              </div>
              <label class="toggle" title="Auto-apply fixes">
                <input
                  id="setting-auto-apply"
                  data-setting="autoApplyFixes"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
          </div>

        </section>

        <section
          class="section"
          id="section-personalization"
          data-settings-section="personalization"
          hidden
        >
          <div class="card">
            <div class="card-heading">
              <h3>Custom instructions</h3>
              <p>Extra instructions for developer sessions on this host.</p>
            </div>
            <div class="instruction-editor">
              <label class="setting-name" for="hostCustomInstructions">Host default</label>
              <span class="setting-description">
                Private to this VS Code extension host; it is not written into the repository.
              </span>
              <textarea
                class="instruction-textarea"
                id="hostCustomInstructions"
                maxlength="8000"
                placeholder="For example: Prefer focused changes, explain tradeoffs, and run relevant tests."
              ></textarea>
              <div class="instruction-footer">
                <span class="character-count" id="hostInstructionCount">0 / 8,000</span>
                <button
                  class="primary-button"
                  type="button"
                  data-instruction-save="host"
                  disabled
                >
                  Save host instructions
                </button>
              </div>
            </div>
            <div class="instruction-editor">
              <label class="setting-name" for="workspaceCustomInstructions">
                Workspace override
              </label>
              <span class="setting-description">
                Leave empty to inherit the host default. Stored in VS Code workspace state, not in a project file.
              </span>
              <textarea
                class="instruction-textarea"
                id="workspaceCustomInstructions"
                maxlength="8000"
                placeholder="Optional instructions for only this workspace."
              ></textarea>
              <div class="instruction-footer">
                <span class="character-count" id="workspaceInstructionCount">0 / 8,000</span>
                <button
                  class="primary-button"
                  type="button"
                  data-instruction-save="workspace"
                  disabled
                >
                  Save workspace override
                </button>
              </div>
            </div>
            <div class="instruction-editor">
              <span class="setting-name">Effective turn prelude</span>
              <span class="setting-description">
                This is the exact custom-instruction block prepended to new local developer turns.
                Repository instruction files are loaded separately by the local runtime to avoid duplication.
              </span>
              <pre class="instruction-preview" id="instructionPrelude">No custom instructions are active.</pre>
              <span class="setting-name instruction-subheading">Runtime-discovered project sources</span>
              <ul class="instruction-sources" id="instructionSources"></ul>
              <div class="action-row">
                <button class="secondary-button" type="button" data-command="openInstructionDocs">
                  Custom-instruction docs
                </button>
              </div>
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Memory</h3>
              <p>Facts you save live in your AGI Cloud account, shared with the web app, the CLI and mobile.</p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-memory">Use saved memory facts</label>
                <span class="setting-description">Include saved facts with chat turns.</span>
              </div>
              <label class="toggle" title="Use saved memory facts">
                <input
                  id="setting-memory"
                  data-setting="memory.enabled"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="action-row">
              <button class="secondary-button" type="button" data-command="openMemory">
                Review saved facts
              </button>
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Editor context</h3>
              <p>What the composer attaches from the editor before you send. Every attachment shows as a removable chip.</p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-editor-context">Attach the active editor</label>
                <span class="setting-description">Control automatic attachments for the open file, selected text, and problems.</span>
              </div>
              <label class="toggle" title="Attach the active editor">
                <input
                  id="setting-editor-context"
                  data-setting="editorContext.autoAttach"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-editor-open-file">Attach the open file</label>
                <span class="setting-description">Add the current file to chat automatically.</span>
              </div>
              <label class="toggle" title="Attach the open file">
                <input id="setting-editor-open-file" data-setting="editorContext.attachOpenFile" data-kind="boolean" type="checkbox" />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-save-open-file">Save the attached file before sending</label>
                <span class="setting-description">Save changes in the open text file attached to chat so AGI's tools can read the same version.</span>
              </div>
              <label class="toggle" title="Save the attached file before sending">
                <input id="setting-save-open-file" data-setting="editorContext.saveOpenFileBeforeSend" data-kind="boolean" type="checkbox" />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-editor-selection">Attach selected text</label>
                <span class="setting-description">Include the highlighted code as a separate attachment.</span>
              </div>
              <label class="toggle" title="Attach selected text">
                <input id="setting-editor-selection" data-setting="editorContext.attachSelection" data-kind="boolean" type="checkbox" />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-respect-gitignore">Respect .gitignore</label>
                <span class="setting-description">Leave files git ignores out of @ file search, and send only the path of one that is open in the editor. Works while VS Code's search.useIgnoreFiles is on.</span>
              </div>
              <label class="toggle" title="Respect .gitignore">
                <input
                  id="setting-respect-gitignore"
                  data-setting="respectGitIgnore"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Editor surfaces</h3>
              <p>Hover actions and code lenses stay off until you turn them on.</p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-hover">Hover actions</label>
                <span class="setting-description">Show AGI quick actions when hovering identifiers.</span>
              </div>
              <label class="toggle" title="Hover actions">
                <input
                  id="setting-hover"
                  data-setting="hoverEnabled"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-code-lens">Code lenses</label>
                <span class="setting-description">
                  Show AGI actions above functions and classes.
                </span>
              </div>
              <label class="toggle" title="Code lenses">
                <input
                  id="setting-code-lens"
                  data-setting="codeLensEnabled"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-mark-agent-edits">Marks on agent edits</label>
                <span class="setting-description">
                  Show what a reply changed in your files, with Keep and Undo at each change.
                </span>
              </div>
              <label class="toggle" title="Marks on agent edits">
                <input
                  id="setting-mark-agent-edits"
                  data-setting="markAgentEdits"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Inline completions</h3>
              <p>
                Opting in sends bounded surrounding code to the cloud completion utility. Sensitive files are excluded.
              </p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-inline-completions">Ghost-text completions</label>
                <span class="setting-description">
                  Requires AGI Cloud sign-in or a configured API key.
                </span>
              </div>
              <label class="toggle" title="Inline completions">
                <input
                  id="setting-inline-completions"
                  data-setting="inlineCompletions.enabled"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-inline-delay">Request delay</label>
                <span class="setting-description">Milliseconds to wait after typing.</span>
              </div>
              <input
                class="number-input"
                id="setting-inline-delay"
                data-setting="inlineCompletions.debounceMs"
                data-kind="number"
                type="number"
                min="50"
                max="2000"
                step="10"
              />
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-inline-length">Maximum suggestion length</label>
                <span class="setting-description">Maximum returned characters per suggestion.</span>
              </div>
              <input
                class="number-input"
                id="setting-inline-length"
                data-setting="inlineCompletions.maxLength"
                data-kind="number"
                type="number"
                min="50"
                max="5000"
                step="50"
              />
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Startup</h3>
              <p>Nothing leaves this machine until you open the AGI view, run an AGI command or reopen an AGI chat tab.</p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-activate-on-startup">Connect when the window opens</label>
                <span class="setting-description">Register this device and read your plan as soon as VS Code starts, instead of waiting for you to open AGI.</span>
              </div>
              <label class="toggle" title="Connect when the window opens">
                <input
                  id="setting-activate-on-startup"
                  data-setting="activateOnStartup"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
          </div>

          <div class="card">
            <div class="card-heading">
              <h3>Telemetry</h3>
              <p>Extension telemetry remains off unless both VS Code and this setting allow it.</p>
            </div>
            <div class="setting-row">
              <div>
                <label class="setting-name" for="setting-telemetry">Share usage events</label>
                <span class="setting-description">Send product usage events, such as a stopped response or an accepted edit, to your AGI account when its product analytics choice allows them. Never your prompts, code or file names.</span>
              </div>
              <label class="toggle" title="Usage events">
                <input
                  id="setting-telemetry"
                  data-setting="telemetryEnabled"
                  data-kind="boolean"
                  type="checkbox"
                />
                <span class="toggle-track" aria-hidden="true"></span>
              </label>
            </div>
            <div class="setting-row">
              <div>
                <span class="setting-name">Product analytics for your account</span>
                <span class="setting-description">Your account's choice applies to every AGI app. A workspace administrator can turn it off for every member.</span>
              </div>
              <button class="secondary-button" type="button" data-command="openPrivacySettings">
                Manage
              </button>
            </div>
          </div>
        </section>

        <section class="section" id="section-usage" data-settings-section="usage" hidden>
          <!--
            Leads with the plan the user is actually on. This section previously
            opened with the debug tier-override dropdown and showed no plan name,
            no allowance and no reset date, a user clicking "Usage & billing"
            found only a developer control. The comparable surface (Codex's
            Usage & billing) opens with the plan, then the balance, then meters.
          -->
          <div class="card">
            <div class="card-heading">
              <h3>Your plan</h3>
              <p>Resolved from the AGI Cloud account signed in to this editor.</p>
            </div>
            <div class="setting-row">
              <div>
                <span class="setting-name" id="currentTierLabel">Unknown</span>
                <span class="setting-description" id="currentTierSource">
                  Sign in on Web to resolve your plan.
                </span>
              </div>
              <div class="control-stack plan-actions">
                <button class="primary-button" id="planSignInButton" type="button" data-command="signIn">
                  Sign in to AGI Cloud
                </button>
                <button class="secondary-button" id="planPlansButton" type="button" data-command="viewPlans">
                  Compare plans
                </button>
                <button class="secondary-button" id="planBillingButton" type="button" data-command="manageBilling" hidden>
                  Billing
                </button>
              </div>
            </div>
            <div class="setting-row" id="planUsageRow" hidden>
              <div>
                <span class="setting-name">Plan usage</span>
                <span class="setting-description" id="planUsageCopy">Usage unavailable</span>
              </div>
              <div
                class="usage-progress"
                id="planUsageProgress"
                role="progressbar"
                aria-label="AGI Cloud plan usage"
                aria-valuemin="0"
                aria-valuemax="100"
                aria-valuenow="0"
              >
                <span id="planUsageFill"></span>
              </div>
            </div>
            <div class="usage-window-list" id="planUsageWindows" hidden></div>
            <div class="setting-row usage-credits-row" id="planCreditsRow" hidden>
              <div>
                <span class="setting-name" id="planCreditsLabel">Credits</span>
                <span class="setting-description" id="planCreditsCopy"></span>
              </div>
              <div class="control-stack">
                <button class="secondary-button" id="planCreditsButton" type="button" data-command="manageBilling">
                  Add credits
                </button>
              </div>
            </div>
            <div class="status plan-status" id="planStatus" role="status" aria-live="polite"></div>
          </div>

          <div class="card" id="usageHistoryCard" hidden>
            <div class="card-heading">
              <h3>Usage history</h3>
              <p id="usageHistoryRange">Settled usage on this account.</p>
            </div>
            <div id="usageHistoryBody"></div>
          </div>

          <details class="card diagnostic-card"${showDeveloperControls ? '' : ' hidden'}>
            <summary>Developer diagnostics</summary>
            <div class="card-heading">
              <h3>Resolved entitlement</h3>
              <p>Read-only account state used to diagnose model admission.</p>
            </div>
            <div class="setting-row">
              <div>
                <span class="setting-name">Current resolved tier</span>
                <span class="setting-description">Read-only value cached from the last account-tier refresh.</span>
              </div>
              <div class="control-stack">
                <span class="pill" id="currentTier">Unknown</span>
              </div>
            </div>
          </details>

          <div class="card">
            <div class="empty-capability">
              <h3>Account-level controls live on Web</h3>
              <p>
                Usage limits, invoices, payment recovery, and organization administration are account-scoped and never inferred from workspace files.
              </p>
              <div class="action-row">
                <button class="primary-button" type="button" data-command="showAccountUsage">
                  Session usage
                </button>
                <button class="secondary-button" type="button" data-command="manageUsage">
                  Manage usage on Web
                </button>
                <button class="secondary-button" type="button" data-command="manageBilling">
                  Billing
                </button>
              </div>
            </div>
          </div>
        </section>

        <section class="section" id="section-mcp" data-settings-section="mcp" hidden>
${capabilityTabs}
          <div class="list-heading">
            <h3 id="mcpServersHeading">Servers</h3>
            <button class="secondary-button" type="button" id="mcpAddServer" hidden>
              <span aria-hidden="true">+</span> Add server
            </button>
          </div>
          <div class="card">
            <div class="capability-list" id="mcpServerList" role="list" aria-labelledby="mcpServersHeading"></div>
          </div>
          <div class="capability-group" id="mcpPluginServers" hidden>
            <div class="list-heading">
              <h3 id="mcpPluginServersHeading">From plugins</h3>
            </div>
            <div class="card">
              <div class="capability-list" id="mcpPluginServerList" role="list" aria-labelledby="mcpPluginServersHeading"></div>
            </div>
          </div>
          <div class="card capability-group">
            <div class="empty-capability">
              <h3>Cloud connectors</h3>
              <p>Managed Cloud connectors are set up on Web and never reach this workspace on their own.</p>
              <div class="action-row">
                <button class="secondary-button" type="button" data-command="manageConnectors">
                  Manage Cloud connectors <span aria-hidden="true">↗</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <section class="section" id="section-hooks" data-settings-section="hooks" hidden>
          <div class="card">
            <div class="empty-capability">
              <h3>Local automation</h3>
              <p>View and manage commands configured for AGI CLI events.</p>
              <div class="action-row">
                <button class="secondary-button" type="button" data-command="showHooks">
                  Manage hooks
                </button>
              </div>
            </div>
          </div>
        </section>

        <section class="section" id="section-plugins" data-settings-section="plugins" hidden>
${capabilityTabs}
          <div class="list-heading">
            <h3 id="pluginListHeading">Installed plugins</h3>
            <button class="secondary-button" type="button" data-command="showPlugins">
              Manage plugins
            </button>
          </div>
          <div class="card">
            <div class="capability-list" id="pluginList" role="list" aria-labelledby="pluginListHeading"></div>
          </div>
          <div class="card capability-group">
            <div
              class="capability-availability-list"
              role="list"
              aria-label="Capability availability in VS Code"
            >
${capabilityAvailabilityRows}
            </div>
          </div>
          <div class="card">
            <div class="empty-capability">
              <h3>Cloud directory</h3>
              <p>Managed Cloud connectors are set up on Web and never reach this workspace on their own.</p>
              <div class="action-row">
                <button class="secondary-button" type="button" data-command="manageConnectors">
                  Open Cloud directory <span aria-hidden="true">↗</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        <section class="section" id="section-skills" data-settings-section="skills" hidden>
${capabilityTabs}
          <div class="list-heading">
            <h3 id="skillListHeading">Loaded skills</h3>
            <button class="secondary-button" type="button" data-command="showSkills">
              Manage skills
            </button>
          </div>
          <div class="card">
            <div class="capability-list" id="skillList" role="list" aria-labelledby="skillListHeading"></div>
          </div>
        </section>

        <section class="section" id="section-account" data-settings-section="account" hidden>
          <div class="card">
            <div class="account-summary">
              <div class="account-line">
                <div class="account-state">
                  <span class="status-dot" id="accountDot" aria-hidden="true"></span>
                  <span id="accountStatus" role="status" aria-live="polite">Checking AGI Cloud connection…</span>
                </div>
                <div class="action-row">
                  <button
                    class="primary-button"
                    id="signInButton"
                    type="button"
                    data-command="signIn"
                  >
                    Sign in
                  </button>
                  <button
                    class="secondary-button"
                    id="signOutButton"
                    type="button"
                    data-command="signOut"
                    hidden
                  >
                    Sign out
                  </button>
                </div>
              </div>
            </div>
          </div>
          <div class="card">
            <div class="empty-capability">
              <h3>Account and organization</h3>
              <p>
                Review session usage here or continue to Web for plan usage, billing, connectors, and Team administration.
              </p>
              <div class="action-row">
                <button class="secondary-button" type="button" data-command="manageAccount">
                  Manage account on Web <span aria-hidden="true">↗</span>
                </button>
                <button class="secondary-button" type="button" data-command="showAccountUsage">
                  Account &amp; usage
                </button>
                <button class="secondary-button" type="button" data-command="manageUsage">
                  Usage on Web
                </button>
                <button class="secondary-button" type="button" data-command="manageTeam">
                  Team &amp; Enterprise
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>

    <script nonce="${nonce}">
      (function () {
        var vscode = acquireVsCodeApi();
        var state = ${serializedState};
        var activeSection = ${serializedSection};
        var freePlanTiers = ${serializedFreePlanTiers};
        var statusTimer;
        var capabilities = ${serializedCapabilities};
        var settingsNav = document.getElementById('settingsNav');
        var navScrollBack = document.getElementById('navScrollBack');
        var navScrollForward = document.getElementById('navScrollForward');
        var sectionCopy = {
          general: {
            title: 'General',
            description: 'Set your defaults for models, approvals, and the composer.'
          },
          configuration: {
            title: 'Runtime',
            description: 'Manage the local runtime and the cloud utility endpoints.'
          },
          personalization: {
            title: 'Instructions & editor',
            description: 'Manage custom instructions and choose where AGI appears in the editor.'
          },
          usage: {
            title: 'Usage & billing',
            description: 'Review the resolved plan and continue to Web for account-level usage and billing.'
          },
          mcp: {
            title: 'MCP servers',
            description: 'Connect external tools and data sources.'
          },
          hooks: {
            title: 'Hooks',
            description: 'Understand which automation belongs to the local AGI runtime.'
          },
          plugins: {
            title: 'Plugins',
            description: 'Manage plugins, skills, and MCP servers.'
          },
          skills: {
            title: 'Skills',
            description: 'Choose which skills the agent can load in this workspace.'
          },
          account: {
            title: 'Cloud account',
            description: 'Manage explicit AGI Cloud sign-in while keeping local workspace chat independent.'
          }
        };
        var settingLabels = {
          apiEndpoint: 'API endpoint',
          model: 'Model',
          cliPath: 'CLI path',
          'composer.followUpBehavior': 'Sending while a response runs',
          'composer.enterBehavior': 'Send key',
          'composer.escapeStops': 'Escape stops response',
          'chat.focusView': 'Focus view',
          continueAfterReload: 'Continue after a reload',
          contextLines: 'Context lines',
          'editorContext.autoAttach': 'Editor context',
          'editorContext.attachOpenFile': 'Open file context',
          'editorContext.saveOpenFileBeforeSend': 'Save the attached file before sending',
          'editorContext.attachSelection': 'Selected text context',
          respectGitIgnore: 'Respect .gitignore',
          telemetryEnabled: 'Telemetry',
          'memory.enabled': 'Memory',
          hoverEnabled: 'Hover actions',
          codeLensEnabled: 'Code lenses',
          markAgentEdits: 'Marks on agent edits',
          autoApplyFixes: 'Auto-apply fixes',
          'inlineCompletions.enabled': 'Inline completions',
          'inlineCompletions.debounceMs': 'Inline completion delay',
          'inlineCompletions.maxLength': 'Inline completion length',
          'agent.mode': 'Approval mode',
          'agent.effort': 'Reasoning effort',
          'agent.thinking': 'Extended thinking',
          'agent.requireShellApproval': 'Ask before every command',
          'context.warningPercent': 'Context warning',
          archiveInactiveSessionsDays: 'Archive inactive sessions',
          activateOnStartup: 'Startup connection',
          chatLocation: 'Open chat in',
          'chat.lockEditorGroups': 'Lock chat editor groups',
          useTerminal: 'Use terminal',
          'terminal.usePythonEnvironment': 'Use the selected Python environment'
        };

        function setStatus(message, kind) {
          var status = document.getElementById('status');
          window.clearTimeout(statusTimer);
          status.textContent = message || '';
          status.dataset.kind = kind || '';
          if (message && kind !== 'error') {
            statusTimer = window.setTimeout(function () {
              status.textContent = '';
              status.dataset.kind = '';
            }, 2600);
          }
        }

        function updateNavOverflow() {
          if (!settingsNav || !navScrollBack || !navScrollForward) return;
          var maxScrollLeft = Math.max(0, settingsNav.scrollWidth - settingsNav.clientWidth);
          navScrollBack.hidden = maxScrollLeft <= 1 || settingsNav.scrollLeft <= 1;
          navScrollForward.hidden = maxScrollLeft <= 1 || settingsNav.scrollLeft >= maxScrollLeft - 1;
        }

        function scrollSettingsNav(direction) {
          if (!settingsNav) return;
          var distance = Math.max(160, Math.round(settingsNav.clientWidth * 0.7));
          if (typeof settingsNav.scrollBy === 'function') {
            settingsNav.scrollBy({ left: direction * distance, behavior: 'smooth' });
          } else {
            settingsNav.scrollLeft += direction * distance;
          }
          window.requestAnimationFrame(updateNavOverflow);
        }

        function setSection(section, moveFocus) {
          if (!sectionCopy[section]) return;
          if (activeSection !== section && document.getElementById('status').dataset.kind !== 'error') {
            setStatus('');
          }
          activeSection = section;
          document.querySelectorAll('[data-settings-section]').forEach(function (panel) {
            panel.hidden = panel.getAttribute('data-settings-section') !== section;
          });
          document.querySelectorAll('.nav-button[data-section]').forEach(function (button) {
            var selected = button.getAttribute('data-section') === section;
            if (selected) {
              button.setAttribute('aria-current', 'page');
              // Below 760px the nav becomes a horizontal scroller wider than its
              // box, so a section selected from anywhere other than a click.
              // restored state, a deep link, keyboard navigation, left its own
              // tab off-screen with no indication of where you were.
              if (typeof button.scrollIntoView === 'function') {
                button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
              }
              window.requestAnimationFrame(updateNavOverflow);
            } else {
              button.removeAttribute('aria-current');
            }
          });
          document.querySelectorAll('.capability-tab[data-capability-tab]').forEach(function (tab) {
            if (tab.getAttribute('data-capability-tab') === section) {
              tab.setAttribute('aria-current', 'page');
            } else {
              tab.removeAttribute('aria-current');
            }
          });
          document.getElementById('pageTitle').textContent = sectionCopy[section].title;
          document.getElementById('pageDescription').textContent = sectionCopy[section].description;
          if (moveFocus) {
            if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
            document.getElementById('pageTitle').focus({ preventScroll: true });
          }
        }

        var SVG_NS = 'http://www.w3.org/2000/svg';

        function appendListNote(container, text) {
          var note = document.createElement('div');
          note.className = 'capability-list-note';
          note.setAttribute('role', 'listitem');
          note.textContent = text;
          container.appendChild(note);
        }

        function capabilityRow(name, detail) {
          var row = document.createElement('div');
          row.className = 'capability-row';
          row.setAttribute('role', 'listitem');
          var copy = document.createElement('div');
          copy.className = 'capability-row-copy';
          var title = document.createElement('span');
          title.className = 'capability-row-name';
          title.textContent = name;
          copy.appendChild(title);
          if (detail) {
            var description = document.createElement('span');
            description.className = 'setting-description';
            description.textContent = detail;
            copy.appendChild(description);
          }
          var actions = document.createElement('div');
          actions.className = 'capability-row-actions';
          row.appendChild(copy);
          row.appendChild(actions);
          return { row: row, actions: actions };
        }

        function capabilitySwitch(kind, id, name, enabled) {
          var label = document.createElement('label');
          label.className = 'toggle';
          label.title = name;
          var input = document.createElement('input');
          input.type = 'checkbox';
          input.setAttribute('role', 'switch');
          input.setAttribute('aria-label', name);
          input.setAttribute('data-capability-switch', kind);
          input.setAttribute('data-capability-switch-id', id);
          input.checked = enabled;
          var track = document.createElement('span');
          track.className = 'toggle-track';
          track.setAttribute('aria-hidden', 'true');
          label.appendChild(input);
          label.appendChild(track);
          input.addEventListener('change', function () {
            input.disabled = true;
            setStatus('Turning ' + name + (input.checked ? ' on…' : ' off…'));
            vscode.postMessage({
              type: 'settings.capability.setEnabled',
              kind: kind,
              id: id,
              enabled: input.checked
            });
          });
          return label;
        }

        function detailsButton(name) {
          var button = document.createElement('button');
          button.type = 'button';
          button.className = 'icon-button';
          button.title = 'Server details';
          button.setAttribute('aria-label', 'Details for ' + name);
          button.setAttribute('data-mcp-details', name);
          var icon = document.createElementNS(SVG_NS, 'svg');
          icon.setAttribute('viewBox', '0 0 24 24');
          icon.setAttribute('fill', 'none');
          icon.setAttribute('stroke', 'currentColor');
          icon.setAttribute('stroke-width', '2');
          icon.setAttribute('stroke-linecap', 'round');
          icon.setAttribute('stroke-linejoin', 'round');
          icon.setAttribute('aria-hidden', 'true');
          var gear = document.createElementNS(SVG_NS, 'path');
          gear.setAttribute(
            'd',
            'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z'
          );
          var hub = document.createElementNS(SVG_NS, 'circle');
          hub.setAttribute('cx', '12');
          hub.setAttribute('cy', '12');
          hub.setAttribute('r', '3');
          icon.appendChild(gear);
          icon.appendChild(hub);
          button.appendChild(icon);
          button.addEventListener('click', function () {
            vscode.postMessage({ type: 'settings.mcp.details', name: name });
          });
          return button;
        }

        function renderListState(container, list, emptyText) {
          container.textContent = '';
          if (list.status === 'loading') {
            appendListNote(container, 'Loading…');
            return false;
          }
          if (list.status === 'unavailable') {
            appendListNote(container, list.message);
            return false;
          }
          if (list.rows.length === 0) {
            appendListNote(container, emptyText);
            return false;
          }
          return true;
        }

        function renderToggleList(containerId, kind, list, emptyText) {
          var container = document.getElementById(containerId);
          if (!container || !renderListState(container, list, emptyText)) return;
          list.rows.forEach(function (item) {
            var parts = capabilityRow(item.name, item.detail);
            if (item.switchable) {
              parts.actions.appendChild(capabilitySwitch(kind, item.id, item.name, item.enabled));
            }
            container.appendChild(parts.row);
          });
        }

        function renderMcpServers(list) {
          var servers = document.getElementById('mcpServerList');
          var pluginServers = document.getElementById('mcpPluginServerList');
          var pluginGroup = document.getElementById('mcpPluginServers');
          var own = list.status === 'ready'
            ? { status: 'ready', rows: list.rows.filter(function (row) { return row.source !== 'plugin'; }) }
            : list;
          var fromPlugins = list.status === 'ready'
            ? list.rows.filter(function (row) { return row.source === 'plugin'; })
            : [];
          if (renderListState(servers, own, 'No MCP servers are configured yet.')) {
            own.rows.forEach(function (server) {
              var parts = capabilityRow(server.name, server.state);
              if (server.inspectable) parts.actions.appendChild(detailsButton(server.name));
              if (server.switchable) {
                parts.actions.appendChild(
                  capabilitySwitch('mcp', server.name, server.name, server.enabled)
                );
              }
              servers.appendChild(parts.row);
            });
          }
          pluginServers.textContent = '';
          fromPlugins.forEach(function (server) {
            pluginServers.appendChild(capabilityRow(server.name, server.state).row);
          });
          pluginGroup.hidden = fromPlugins.length === 0;
          return own;
        }

        function renderCapabilities(next) {
          capabilities = next;
          var ownServers = renderMcpServers(next.mcp);
          renderToggleList('pluginList', 'plugin', next.plugins, 'No plugins are installed yet.');
          renderToggleList('skillList', 'skill', next.skills, 'No skills are loaded in this workspace.');
          var counts = { mcp: ownServers, plugins: next.plugins, skills: next.skills };
          document.querySelectorAll('[data-capability-count]').forEach(function (count) {
            var listed = counts[count.getAttribute('data-capability-count')];
            count.textContent = listed && listed.status === 'ready' ? String(listed.rows.length) : '';
          });
          document.getElementById('mcpAddServer').hidden = !next.canAddMcpServer;
        }

        function renderPlanUsageWindows(windows) {
          var container = document.getElementById('planUsageWindows');
          if (!container) return;
          container.textContent = '';
          windows.forEach(function (row) {
            var item = document.createElement('div');
            item.className = 'setting-row';
            var copy = document.createElement('div');
            var name = document.createElement('span');
            name.className = 'setting-name';
            name.textContent = row.label;
            var description = document.createElement('span');
            description.className = 'setting-description';
            description.textContent = row.reset ? row.usage + ', ' + row.reset : row.usage;
            copy.appendChild(name);
            copy.appendChild(description);
            var progress = document.createElement('div');
            progress.className = 'usage-progress';
            progress.setAttribute('role', 'progressbar');
            progress.setAttribute('aria-label', row.label + ' usage');
            progress.setAttribute('aria-valuemin', '0');
            progress.setAttribute('aria-valuemax', '100');
            progress.setAttribute('aria-valuenow', String(row.usedPercent));
            progress.setAttribute('aria-valuetext', row.usage);
            progress.classList.toggle('is-warning', row.usedPercent >= 80);
            var fill = document.createElement('span');
            fill.style.width = row.usedPercent + '%';
            progress.appendChild(fill);
            item.appendChild(copy);
            item.appendChild(progress);
            container.appendChild(item);
          });
          container.hidden = windows.length === 0;
        }

        function renderPlanCredits(credits) {
          var row = document.getElementById('planCreditsRow');
          if (!row) return;
          row.hidden = !credits;
          if (!credits) return;
          document.getElementById('planCreditsLabel').textContent = credits.label;
          document.getElementById('planCreditsCopy').textContent =
            credits.balance + ', ' + credits.spendability;
          document.getElementById('planCreditsButton').textContent = credits.topUpLabel;
        }

        function appendUsageHistoryList(body, caption, rows) {
          if (!rows || rows.length === 0) return;
          var heading = document.createElement('h4');
          heading.className = 'usage-history-caption';
          heading.textContent = caption;
          var list = document.createElement('ul');
          list.className = 'usage-history-list';
          rows.forEach(function (row) {
            var item = document.createElement('li');
            item.className = 'usage-history-row';
            var label = document.createElement('span');
            label.textContent = row.label;
            var value = document.createElement('span');
            value.className = 'usage-history-value';
            value.textContent = row.credits ? row.credits + ', ' + row.requests : row.requests;
            item.appendChild(label);
            item.appendChild(value);
            list.appendChild(item);
          });
          body.appendChild(heading);
          body.appendChild(list);
        }

        function renderUsageHistory(history) {
          var card = document.getElementById('usageHistoryCard');
          var range = document.getElementById('usageHistoryRange');
          var body = document.getElementById('usageHistoryBody');
          if (!card || !range || !body) return;
          body.textContent = '';
          card.hidden = !history;
          if (!history) return;
          if (history.status !== 'ready') {
            range.textContent = 'Settled usage on this account.';
            var failure = document.createElement('p');
            failure.className = 'status plan-status';
            failure.dataset.kind = 'error';
            failure.setAttribute('role', 'status');
            failure.textContent = history.message;
            body.appendChild(failure);
            return;
          }
          var summary = history.summary;
          range.textContent =
            'Settled usage in the ' + summary.rangeLabel + ': ' +
            (summary.total ? summary.total + ' across ' : '') + summary.totalRequests + '.';
          appendUsageHistoryList(body, 'By product area', summary.byWorkload);
          appendUsageHistoryList(body, 'By model', summary.byModel);
          appendUsageHistoryList(body, summary.periodCaption, summary.byPeriod);
          if (summary.unsettled) {
            var pending = document.createElement('p');
            pending.className = 'status plan-status';
            pending.textContent = summary.unsettled + '.';
            body.appendChild(pending);
          }
        }

        function syncBypassNote() {
          var modeControl = document.getElementById('setting-agent-mode');
          var note = document.getElementById('agent-mode-bypass-note');
          if (modeControl && note) note.hidden = modeControl.value !== 'bypass';
        }

        function applySnapshot(nextState) {
          state = nextState;
          document.querySelectorAll('[data-setting]').forEach(function (control) {
            var key = control.getAttribute('data-setting');
            if (!key || !Object.prototype.hasOwnProperty.call(state.values, key)) return;
            var value = state.values[key];
            if (control instanceof HTMLInputElement && control.type === 'checkbox') {
              control.checked = Boolean(value);
            } else if (
              control instanceof HTMLInputElement ||
              control instanceof HTMLSelectElement
            ) {
              control.value = String(value);
            }
            control.disabled = false;
            control.removeAttribute('aria-invalid');
          });
          syncBypassNote();

          var modelPreference = document.getElementById('setting-model');
          if (modelPreference) {
            modelPreference.value = String(state.modelLabel || state.values.model || 'Auto');
          }

          document.getElementById('currentTier').textContent =
            String(state.values.currentTier || 'unknown');
          var tierLabelEl = document.getElementById('currentTierLabel');
          var tierSourceEl = document.getElementById('currentTierSource');
          var planSignInButton = document.getElementById('planSignInButton');
          var planBillingButton = document.getElementById('planBillingButton');
          var planUsageRow = document.getElementById('planUsageRow');
          var planUsageCopy = document.getElementById('planUsageCopy');
          var planUsageProgress = document.getElementById('planUsageProgress');
          var planUsageFill = document.getElementById('planUsageFill');
          var planStatus = document.getElementById('planStatus');
          var accountAuthStatus = state.accountStatus ||
            (state.accountConnected === null ? 'loading' : state.accountConnected ? 'signed-in' : 'signed-out');
          var identity = state.accountIdentity || null;
          var tierInfo = state.tierInfo || null;
          var planUsage = state.planUsage || null;
          var connected = accountAuthStatus === 'signed-in';
          var planTierKey = tierInfo
            ? tierInfo.accountPlanTier || tierInfo.tier
            : identity
              ? identity.tier
              : null;
          var freePlan = connected && freePlanTiers.indexOf(planTierKey) !== -1;
          var usageWindows = (connected && !freePlan && planUsage && planUsage.windows) || [];
          renderPlanUsageWindows(usageWindows);
          renderPlanCredits(connected && !freePlan && planUsage ? planUsage.credits : null);
          renderUsageHistory(connected && !freePlan ? state.usageHistory || null : null);
          var planPlansButton = document.getElementById('planPlansButton');
          if (planPlansButton) {
            planPlansButton.textContent = freePlan ? 'Upgrade' : 'Compare plans';
            planPlansButton.classList.toggle('primary-button', freePlan);
            planPlansButton.classList.toggle('secondary-button', !freePlan);
          }

          if (tierLabelEl) {
            tierLabelEl.textContent = connected && identity
              ? identity.planName + ' plan'
              : connected
                ? 'AGI Cloud account'
                : accountAuthStatus === 'expired'
                  ? 'Session expired'
                  : accountAuthStatus === 'loading'
                    ? 'Checking plan…'
                    : 'No AGI subscription connected';
          }
          if (tierSourceEl) {
            tierSourceEl.textContent = connected && identity
              ? identity.displayName + (identity.email ? ', ' + identity.email : '')
              : connected
                ? 'Your editor session is active, but account details are temporarily unavailable.'
                : accountAuthStatus === 'expired'
                  ? 'Sign in again to restore AGI subscription access. Local models and your own key remain separate.'
                  : accountAuthStatus === 'loading'
                    ? 'Resolving the browser-approved AGI Cloud session.'
                    : 'Sign in for AGI subscription features. Local models and your own key do not require an AGI plan.';
          }
          if (planSignInButton) planSignInButton.hidden = connected || accountAuthStatus === 'loading';
          if (planBillingButton) planBillingButton.hidden = !connected;
          if (planUsageRow) {
            planUsageRow.hidden =
              !connected || freePlan || !tierInfo || typeof tierInfo.usagePercentage !== 'number' ||
              usageWindows.length > 0;
          }
          if (planUsageCopy && tierInfo && typeof tierInfo.usagePercentage === 'number') {
            var used = Math.max(0, Math.min(100, Math.round(tierInfo.usagePercentage)));
            var resetCopy = tierInfo.resetsAt
              ? ', resets ' + new Date(tierInfo.resetsAt).toLocaleDateString()
              : '';
            planUsageCopy.textContent = used + '% used' + resetCopy;
            if (planUsageProgress) {
              planUsageProgress.setAttribute('aria-valuenow', String(used));
              planUsageProgress.setAttribute('aria-valuetext', used + '% used' + resetCopy);
              planUsageProgress.classList.toggle('is-warning', used >= 80);
            }
            if (planUsageFill) planUsageFill.style.width = used + '%';
          }
          if (planStatus) {
            var billingIssue = Boolean(tierInfo && tierInfo.accountPlanTier);
            var scheduledCancellation = Boolean(
              identity && identity.cancelAtPeriodEnd && identity.currentPeriodEnd
            );
            var cancellationDate = scheduledCancellation
              ? new Date(identity.currentPeriodEnd).toLocaleDateString()
              : '';
            var billingOwner = identity && identity.subscriptionSource === 'apple'
              ? 'Apple App Store'
              : identity && identity.subscriptionSource === 'google'
                ? 'Google Play'
                : identity && identity.subscriptionSource === 'stripe'
                  ? 'Web billing'
                  : identity && identity.subscriptionSource === 'manual'
                    ? 'Organization-managed billing'
                    : '';
            planStatus.textContent = billingIssue
              ? (((planUsage && planUsage.planLabel) || tierInfo.accountPlanTier) + ' billing needs attention. Managed developer access is paused; Local models and your own key remain available.')
              : scheduledCancellation
                ? identity.planName + ' remains active through ' + cancellationDate +
                  ', then ends.' + (billingOwner ? ' Billing owner: ' + billingOwner + '.' : '')
              : connected && !tierInfo
                ? 'Plan usage is temporarily unavailable. Your runtime boundary is unchanged.'
                : connected && billingOwner
                  ? 'Billing owner: ' + billingOwner + '.'
                  : '';
            planStatus.dataset.kind = billingIssue ? 'error' : '';
          }

          var trustPill = document.getElementById('trustPill');
          trustPill.textContent = state.workspaceTrusted
            ? 'Trusted workspace'
            : 'Restricted workspace';
          trustPill.classList.toggle('warning', !state.workspaceTrusted);
          trustPill.hidden = state.workspaceTrusted;

          var overrideNotice = document.getElementById('overrideNotice');
          if (state.workspaceOverrides.length > 0) {
            var labels = state.workspaceOverrides.map(function (key) {
              return settingLabels[key] || key;
            });
            // Carry the ACTION inside the notice rather than pointing at a
            // button elsewhere. The sidebar footer that holds "Open raw settings"
            // is display:none below 760px, so at narrow widths this text was
            // instructing the user to click a control they could not see.
            overrideNotice.textContent = '';
            var overrideText = document.createElement('span');
            overrideText.textContent =
              'Workspace settings currently override these user values: ' +
              labels.join(', ') +
              '. ';
            var overrideAction = document.createElement('button');
            overrideAction.type = 'button';
            overrideAction.className = 'override-notice-action';
            overrideAction.setAttribute('data-command', 'openRawSettings');
            overrideAction.textContent = 'Open raw settings';
            overrideNotice.appendChild(overrideText);
            overrideNotice.appendChild(overrideAction);
            overrideNotice.hidden = false;
          } else {
            overrideNotice.hidden = true;
            overrideNotice.textContent = '';
          }

          connected = state.accountConnected;
          var accountDot = document.getElementById('accountDot');
          var accountStatus = document.getElementById('accountStatus');
          var signInButton = document.getElementById('signInButton');
          var signOutButton = document.getElementById('signOutButton');
          accountDot.classList.toggle('connected', connected === true);
          if (accountAuthStatus === 'loading') {
            accountStatus.textContent = 'Checking AGI Cloud connection…';
            signInButton.hidden = true;
            signOutButton.hidden = true;
          } else if (accountAuthStatus === 'expired') {
            accountStatus.textContent = 'AGI Cloud session expired';
            signInButton.textContent = 'Sign in again';
            signInButton.hidden = false;
            signOutButton.hidden = true;
          } else if (connected) {
            accountStatus.textContent = identity
              ? identity.displayName + ', ' + identity.planName + ' plan'
              : 'Connected to AGI Cloud, account details unavailable';
            signInButton.textContent = 'Sign in';
            signInButton.hidden = true;
            signOutButton.hidden = false;
          } else {
            accountStatus.textContent = 'AGI Cloud not connected';
            signInButton.textContent = 'Sign in';
            signInButton.hidden = false;
            signOutButton.hidden = true;
          }

          document.getElementById('agentConfigPath').textContent =
            state.agentConfigPath || '~/.agiworkforce/config.toml';

          var instructionContext = state.instructionContext || {
            host: '',
            workspace: '',
            effective: '',
            effectiveScope: 'none',
            turnPrelude: '',
            projectSources: []
          };
          var hostInstructions = document.getElementById('hostCustomInstructions');
          var workspaceInstructions = document.getElementById('workspaceCustomInstructions');
          var hostHasDraft = hostInstructions.value !== savedInstructions.host;
          var workspaceHasDraft = workspaceInstructions.value !== savedInstructions.workspace;
          savedInstructions.host = instructionContext.host || '';
          savedInstructions.workspace = instructionContext.workspace || '';
          if (!hostHasDraft && document.activeElement !== hostInstructions) {
            hostInstructions.value = savedInstructions.host;
          }
          if (!workspaceHasDraft && document.activeElement !== workspaceInstructions) {
            workspaceInstructions.value = savedInstructions.workspace;
          }
          updateInstructionCount('host');
          updateInstructionCount('workspace');
          updateInstructionSaveState('host');
          updateInstructionSaveState('workspace');
          document.getElementById('instructionPrelude').textContent =
            instructionContext.turnPrelude || 'No custom instructions are active.';

          var instructionSources = document.getElementById('instructionSources');
          instructionSources.textContent = '';
          var projectSources = Array.isArray(instructionContext.projectSources)
            ? instructionContext.projectSources
            : [];
          if (projectSources.length === 0) {
            var emptySource = document.createElement('li');
            emptySource.className = 'instruction-source';
            emptySource.textContent =
              'No AGENTS.md, CLAUDE.md, or .agiworkforce/instructions.md source was found.';
            instructionSources.appendChild(emptySource);
          } else {
            projectSources.forEach(function (source) {
              var item = document.createElement('li');
              item.className = 'instruction-source';
              var name = document.createElement('strong');
              name.textContent = source.fileName || 'Instruction file';
              var detail = document.createElement('span');
              detail.textContent =
                (source.truncated ? 'Preview truncated, ' : '') + (source.path || '');
              item.appendChild(name);
              item.appendChild(detail);
              instructionSources.appendChild(item);
            });
          }
        }

        var savedInstructions = { host: '', workspace: '' };
        var pendingInstructions = { host: null, workspace: null };

        function instructionTextarea(scope) {
          return document.getElementById(
            scope === 'host' ? 'hostCustomInstructions' : 'workspaceCustomInstructions'
          );
        }

        function updateInstructionSaveState(scope) {
          var button = document.querySelector('[data-instruction-save="' + scope + '"]');
          if (!button) return;
          button.disabled = instructionTextarea(scope).value === savedInstructions[scope];
        }

        function updateInstructionCount(scope) {
          var textarea = document.getElementById(
            scope === 'host' ? 'hostCustomInstructions' : 'workspaceCustomInstructions'
          );
          var count = document.getElementById(
            scope === 'host' ? 'hostInstructionCount' : 'workspaceInstructionCount'
          );
          count.textContent = textarea.value.length.toLocaleString() + ' / 8,000';
        }

        function describeInvalidValue(control, value) {
          if (control.getAttribute('data-kind') === 'number') {
            if (control.value.trim() === '' || !Number.isInteger(value)) {
              return 'must be a whole number.';
            }
            var min = control.getAttribute('min');
            var max = control.getAttribute('max');
            if (min !== null && value < Number(min)) return 'must be at least ' + min + '.';
            if (max !== null && value > Number(max)) return 'must be at most ' + max + '.';
            return '';
          }
          if (typeof value === 'string' && value.trim() === '') return 'cannot be empty.';
          return '';
        }

        function readControlValue(control) {
          if (control instanceof HTMLInputElement && control.type === 'checkbox') {
            return control.checked;
          }
          if (control.getAttribute('data-kind') === 'number') {
            return Number(control.value);
          }
          return control.value;
        }

        document.querySelectorAll('.nav-button[data-section]').forEach(function (button) {
          button.addEventListener('click', function () {
            setSection(button.getAttribute('data-section'), true);
          });
        });

        if (settingsNav) settingsNav.addEventListener('scroll', updateNavOverflow, { passive: true });
        window.addEventListener('resize', updateNavOverflow);
        if (navScrollBack) {
          navScrollBack.addEventListener('click', function () { scrollSettingsNav(-1); });
        }
        if (navScrollForward) {
          navScrollForward.addEventListener('click', function () { scrollSettingsNav(1); });
        }

        document.querySelectorAll('.capability-tab[data-capability-tab]').forEach(function (tab) {
          tab.addEventListener('click', function () {
            var section = tab.getAttribute('data-capability-tab');
            setSection(section, false);
            var target = document.querySelector(
              '#section-' + section + ' .capability-tab[data-capability-tab="' + section + '"]'
            );
            if (target) target.focus();
          });
        });

        document.getElementById('mcpAddServer').addEventListener('click', function () {
          vscode.postMessage({ type: 'settings.mcp.add' });
        });

        document.querySelectorAll('[data-setting]').forEach(function (control) {
          control.addEventListener('change', function () {
            var key = control.getAttribute('data-setting');
            if (!key) return;
            if (key === 'agent.mode') syncBypassNote();
            var value = readControlValue(control);
            var problem = describeInvalidValue(control, value);
            if (problem) {
              control.setAttribute('aria-invalid', 'true');
              setStatus((settingLabels[key] || key) + ' ' + problem, 'error');
              return;
            }
            control.removeAttribute('aria-invalid');
            control.disabled = true;
            setStatus('Saving ' + (settingLabels[key] || key) + '…');
            vscode.postMessage({
              type: 'settings.update',
              key: key,
              value: value
            });
          });
        });

        // Delegated, not bound per element. querySelectorAll runs once at init,
        // so any [data-command] control created later, the override notice's
        // inline "Open raw settings" action, for one, silently did nothing when
        // clicked. Delegation covers every present and future command button.
        document.addEventListener('click', function (event) {
          var target = event.target;
          if (!(target instanceof Element)) return;
          var button = target.closest('[data-command]');
          if (!button) return;
          var command = button.getAttribute('data-command');
          if (!command) return;
          vscode.postMessage({ type: 'settings.command', command: command });
        });

        ['host', 'workspace'].forEach(function (scope) {
          var textarea = document.getElementById(
            scope === 'host' ? 'hostCustomInstructions' : 'workspaceCustomInstructions'
          );
          textarea.addEventListener('input', function () {
            updateInstructionCount(scope);
            updateInstructionSaveState(scope);
          });
        });

        document.querySelectorAll('[data-instruction-save]').forEach(function (button) {
          button.addEventListener('click', function () {
            var scope = button.getAttribute('data-instruction-save');
            if (scope !== 'host' && scope !== 'workspace') return;
            var textarea = document.getElementById(
              scope === 'host' ? 'hostCustomInstructions' : 'workspaceCustomInstructions'
            );
            pendingInstructions[scope] = textarea.value;
            setStatus('Saving ' + (scope === 'host' ? 'host instructions' : 'workspace override') + '…');
            vscode.postMessage({
              type: 'settings.instructions.update',
              scope: scope,
              value: textarea.value
            });
          });
        });

        window.addEventListener('message', function (event) {
          var message = event.data;
          if (!message || typeof message !== 'object') return;
          if (message.type === 'settings.snapshot') {
            applySnapshot(message.state);
          } else if (message.type === 'settings.saved') {
            setStatus((settingLabels[message.key] || message.key) + ' saved.');
          } else if (message.type === 'settings.capability.saved') {
            setStatus(message.message);
          } else if (message.type === 'settings.instructions.saved') {
            if (
              (message.scope === 'host' || message.scope === 'workspace') &&
              pendingInstructions[message.scope] !== null
            ) {
              savedInstructions[message.scope] = pendingInstructions[message.scope];
              pendingInstructions[message.scope] = null;
              updateInstructionSaveState(message.scope);
            }
            setStatus(
              message.scope === 'workspace'
                ? 'Workspace instruction override saved.'
                : 'Host instructions saved.'
            );
          } else if (message.type === 'settings.capabilities') {
            renderCapabilities(message.capabilities);
          } else if (message.type === 'settings.error') {
            setStatus(message.message || 'The setting could not be saved.', 'error');
            applySnapshot(state);
            renderCapabilities(capabilities);
          } else if (message.type === 'settings.navigate') {
            setSection(message.section, true);
          }
        });

        applySnapshot(state);
        renderCapabilities(capabilities);
        setSection(activeSection, false);
        updateNavOverflow();
        vscode.postMessage({ type: 'settings.ready' });
      })();
    </script>
  </body>
</html>`;
}
