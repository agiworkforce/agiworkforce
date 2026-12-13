import type {
  CancelComputerUseMessage,
  ComputerUseCommandResponse,
  ComputerUseGuidanceMessage,
  GetComputerUseStateMessage,
} from '../../types';
import type { AgentLoopStep, AgentLoopUsage } from '../computer-use/agentLoop';
import {
  APPROVAL_TIMEOUT_MS,
  DEFAULT_MAX_AGENT_STEPS,
  MAX_RUN_GUIDANCE_CHARS,
} from '../computer-use/agentLoop';
import {
  ASK_BEFORE_ACTING_KEY,
  browserPermissionModeToStored,
  DEFAULT_BROWSER_PERMISSION_MODE,
  readBrowserPermissionMode,
  type BrowserPermissionMode,
} from '../computer-use/askBeforeActing';
import {
  BROWSER_CONTROL_CONSENT_BODY,
  BROWSER_CONTROL_CONSENT_HEADLINE,
} from '../computer-use/browserControlConsent';
import { getAuthToken } from '../computer-use/cloudAgentClient';
import { WORKER_RESTARTED_REASON } from '../computer-use/runMarker';
import { USER_TAKEOVER_MAX_MINUTES } from '../computer-use/runOwnership';
import { assistantHostWindowId } from '../surface/assistantPanel';
import { isImeComposingKey } from '@agiworkforce/unified-chat/ime-composition';
import { t } from '../../i18n';
import { buildImageViewerButton } from './mediaViewer';
import {
  uploadSelectedUserFiles,
  type BrowserUploadBinding,
  type BrowserUploadedFileMetadata,
} from '../computer-use/userFileUpload';
import { startApprovalArming } from './approvalArming';

export const COMPUTER_USE_PANEL_CSS = `
  /* Computer Use tab panel */
  #sp-cu-panel {
    display: none;
    flex-direction: column;
    height: 100%;
    overflow: hidden;
  }

  #sp-cu-panel.sp-tab-visible {
    display: flex;
  }

  /* Handoff banner */
  .sp-cu-banner {
    display: none;
    align-items: flex-start;
    gap: 10px;
    padding: 10px 14px;
    background: var(--agi-ext-surface);
    border-bottom: 1px solid var(--agi-ext-border);
    font-size: var(--type-caption-size);
    color: var(--agi-ext-text);
    flex-shrink: 0;
  }

  .sp-cu-banner.visible {
    display: flex;
  }

  .sp-cu-banner-icon {
    font-size: var(--type-h3-size);
    flex-shrink: 0;
    margin-top: 1px;
  }

  .sp-cu-banner-text {
    flex: 1;
    line-height: var(--type-body-height);
    /* min-width:0 is required for a flex child to shrink below its min-content
       width. Without it a long unbroken error string (a URL, a stack frame, a
       selector) held the banner wider than the ~320px side panel and the text
       ran off the edge unrecoverably. .sp-cu-step-body two rules down already
       had this pair. */
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sp-cu-banner-title {
    font-weight: 600;
    color: var(--agi-ext-text);
    margin-bottom: 2px;
  }

  .sp-cu-banner-sub {
    font-size: var(--type-caption-size);
    color: var(--agi-ext-text-muted);
  }

  /* Outcome tinting. The banner reports three different endings and used one
     accent for all of them, so a completed run was styled as an escalation. */
  .sp-cu-banner[data-kind='success'] {
    background: var(--agi-ext-success-bg);
    border-bottom-color: var(--agi-ext-success-border);
  }

  .sp-cu-banner[data-kind='success'] .sp-cu-banner-title {
    color: var(--agi-ext-success-text);
  }

  .sp-cu-banner[data-kind='error'] {
    background: var(--agi-ext-danger-bg);
    border-bottom-color: var(--agi-ext-danger-border);
  }

  .sp-cu-banner[data-kind='error'] .sp-cu-banner-title {
    color: var(--agi-ext-danger-text);
  }

  /* Controls bar */
  .sp-cu-controls {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    border-bottom: 1px solid var(--agi-ext-border);
    flex-shrink: 0;
    flex-wrap: wrap;
  }

  .sp-cu-controls-label {
    font-size: var(--type-caption-size);
    color: var(--agi-ext-text-muted);
    flex: 1 0 auto;
  }

  .sp-cu-ask-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--type-label-size);
    color: var(--agi-ext-text-muted);
    cursor: pointer;
    user-select: none;
  }

  .sp-cu-ask-toggle input[type="checkbox"] {
    accent-color: var(--agi-ext-accent);
    width: 14px;
    height: 14px;
    cursor: pointer;
  }

  .sp-cu-clear-btn {
    background: none;
    border: 1px solid var(--agi-ext-border-control);
    border-radius: var(--corner-control);
    color: var(--agi-ext-text-muted);
    font-size: var(--type-label-size);
    padding: 3px 10px;
    min-height: 24px;
    cursor: pointer;
    transition: border-color var(--duration-instant), color var(--duration-instant);
  }

  .sp-cu-clear-btn:hover:not(:disabled) {
    background: var(--agi-ext-hover);
    color: var(--agi-ext-text);
  }
  .sp-cu-clear-btn:disabled { color: var(--agi-ext-text-muted); cursor: wait; }

  .sp-cu-takeover-btn {
    background: none;
    border: 1px solid var(--agi-ext-border);
    border-radius: var(--corner-control);
    color: var(--agi-ext-text);
    font-size: var(--type-label-size);
    padding: 3px 10px;
    min-height: 24px;
    cursor: pointer;
  }

  .sp-cu-takeover-btn:hover {
    border-color: var(--agi-ext-accent);
  }

  .sp-cu-takeover-btn[hidden],
  .sp-cu-run-btn[hidden] {
    display: none;
  }

  .sp-cu-run-btn {
    background: var(--agi-ext-primary);
    color: var(--agi-ext-on-primary);
    border: 1px solid var(--agi-ext-border-control);
    border-radius: var(--corner-control);
    font-size: var(--type-label-size);
    font-weight: 500;
    padding: 4px 12px;
    cursor: pointer;
    transition: background var(--duration-instant);
    flex-shrink: 0;
  }

  .sp-cu-run-btn:hover:not(:disabled) {
    background: var(--agi-ext-primary-hover);
  }

  .sp-cu-run-btn:disabled {
    cursor: not-allowed;
    color: var(--agi-ext-text-muted);
    background: var(--agi-ext-hover);
  }

  .sp-cu-stop-btn {
    display: none;
    background: var(--agi-ext-primary);
    color: var(--agi-ext-on-primary);
    border: 1px solid var(--agi-ext-border-control);
    border-radius: var(--corner-control);
    font-size: var(--type-label-size);
    font-weight: 600;
    padding: 3px 11px;
    min-height: 24px;
    cursor: pointer;
    flex-shrink: 0;
  }

  .sp-cu-stop-btn.visible {
    display: inline-flex;
  }

  .sp-cu-stop-btn:hover:not(:disabled) {
    background: var(--agi-ext-primary-hover);
  }

  .sp-cu-stop-btn:disabled {
    cursor: wait;
    color: var(--agi-ext-text-muted);
    background: var(--agi-ext-hover);
  }

  .sp-cu-steps-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 8px 14px;
    background: none;
    border: none;
    border-bottom: 1px solid var(--agi-ext-border);
    font: inherit;
    font-size: var(--type-label-size);
    font-weight: 600;
    color: var(--agi-ext-text);
    text-align: left;
    cursor: pointer;
    flex-shrink: 0;
  }

  .sp-cu-steps-toggle:hover {
    background: var(--agi-ext-hover);
  }

  .sp-cu-steps-toggle:focus-visible {
    outline: 2px solid var(--agi-ext-focus);
    outline-offset: -2px;
  }

  .sp-cu-steps-chevron {
    display: inline-block;
    transition: transform var(--duration-instant);
  }

  .sp-cu-steps-toggle[aria-expanded='true'] .sp-cu-steps-chevron {
    transform: rotate(90deg);
  }

  /* Action log */
  #sp-cu-log {
    flex: 1;
    overflow-y: auto;
    padding: 8px 0;
  }

  .sp-cu-empty {
    padding: 32px 20px;
    text-align: center;
    font-size: var(--type-caption-size);
    color: var(--agi-ext-text-muted);
    line-height: var(--type-caption-height);
  }

  .sp-cu-step {
    display: flex;
    gap: 10px;
    padding: 7px 14px;
    border-bottom: 1px solid var(--agi-ext-border);
    align-items: flex-start;
    transition: background var(--duration-instant);
  }

  .sp-cu-step:last-child {
    border-bottom: none;
  }

  .sp-cu-step:hover {
    background: var(--agi-ext-hover);
  }

  .sp-cu-step-icon {
    font-size: var(--type-body-large-size);
    flex-shrink: 0;
    width: 18px;
    text-align: center;
    margin-top: 1px;
  }

  .sp-cu-step-body {
    flex: 1;
    min-width: 0;
  }

  .sp-cu-step-title {
    font-size: var(--type-caption-size);
    font-weight: 500;
    color: var(--agi-ext-text);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .sp-cu-step-detail {
    font-size: var(--type-caption-size);
    color: var(--agi-ext-text-muted);
    margin-top: 2px;
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 60px;
    overflow: hidden;
  }

  .sp-cu-step-detail.expanded {
    max-height: none;
  }

  .sp-cu-step-time {
    font-size: var(--type-caption-size);
    color: var(--agi-ext-text-muted);
    flex-shrink: 0;
    margin-top: 3px;
  }

  /* Task composer and site setup */
  .sp-cu-task {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 14px;
    border-bottom: 1px solid var(--agi-ext-border);
    flex-shrink: 0;
  }

  .sp-cu-task-label {
    font-size: var(--type-caption-size);
    font-weight: 600;
    color: var(--agi-ext-text-muted);
  }

  #sp-cu-goal {
    width: 100%;
    min-height: 52px;
    box-sizing: border-box;
    resize: vertical;
    padding: 7px 9px;
    border: 1px solid var(--agi-ext-border);
    border-radius: var(--corner-control);
    background: var(--agi-ext-bg);
    color: var(--agi-ext-text);
    font: inherit;
    font-size: var(--type-caption-size);
    line-height: var(--type-caption-height);
  }

  #sp-cu-goal:focus-visible {
    outline: 2px solid var(--agi-ext-focus);
    outline-offset: -2px;
  }

  .sp-cu-guidance {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 14px;
    border-top: 1px solid var(--agi-ext-border);
    flex-shrink: 0;
  }

  .sp-cu-guidance[hidden],
  .sp-cu-guidance-notice[hidden] {
    display: none;
  }

  .sp-cu-guidance-row {
    display: flex;
    align-items: flex-end;
    gap: 8px;
  }

  .sp-cu-guidance-notice {
    margin: 0;
    font-size: var(--type-caption-size);
    line-height: var(--type-caption-height);
    color: var(--agi-ext-text-muted);
  }

  #sp-cu-guidance-input {
    flex: 1;
    min-width: 0;
    box-sizing: border-box;
    resize: none;
    padding: 7px 12px;
    border: 1px solid var(--agi-ext-border);
    border-radius: var(--corner-control);
    background: var(--agi-ext-bg);
    color: var(--agi-ext-text);
    font: inherit;
    font-size: var(--type-caption-size);
    line-height: var(--type-caption-height);
  }

  #sp-cu-guidance-input:focus-visible {
    outline: 2px solid var(--agi-ext-focus);
    outline-offset: -2px;
  }

  .sp-cu-task-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .sp-cu-task-site {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    color: var(--agi-ext-text-muted);
    font-size: var(--type-caption-size);
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sp-cu-setup {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 10px 14px 0;
    padding: 10px 12px;
    border: 1px solid var(--agi-ext-warning-border);
    border-radius: var(--corner-field);
    background: var(--agi-ext-warning-bg);
    flex-shrink: 0;
  }

  .sp-cu-setup[hidden] {
    display: none;
  }

  .sp-cu-setup-title {
    font-size: var(--type-caption-size);
    font-weight: 600;
    color: var(--agi-ext-text);
  }

  .sp-cu-setup-headline {
    font-size: var(--type-caption-size);
    font-weight: 600;
    color: var(--agi-ext-warning-text);
  }

  .sp-cu-setup-body {
    margin: 0;
    font-size: var(--type-caption-size);
    line-height: var(--type-caption-height);
    color: var(--agi-ext-text-muted);
  }

  .sp-cu-setup .sp-cu-run-btn {
    align-self: flex-start;
  }

  @media (pointer: coarse) {
    .sp-cu-run-btn,
    .sp-cu-stop-btn {
      min-height: 44px;
    }
  }

  /* Screenshot thumbnails */
  .sp-cu-screenshot {
    display: block;
    width: calc(100% - 28px);
    margin: 6px 14px;
    padding: 0;
    background: none;
    border: 1px solid var(--agi-ext-border);
    border-radius: var(--corner-control);
    overflow: hidden;
    cursor: pointer;
    transition: border-color var(--duration-instant);
    max-width: 100%;
  }

  .sp-cu-screenshot:hover {
    border-color: var(--agi-ext-accent);
  }

  .sp-cu-screenshot img {
    width: 100%;
    height: auto;
    display: block;
    border-radius: var(--corner-control);
  }

  /* Step kind colours */
  .sp-cu-step.kind-tool_call .sp-cu-step-icon { color: var(--agi-ext-text-muted); }
  .sp-cu-step.kind-tool_result .sp-cu-step-icon { color: var(--agi-ext-text-muted); }
  .sp-cu-step.kind-tool_result[data-outcome='succeeded'] .sp-cu-step-icon { color: var(--agi-ext-success-text); }
  .sp-cu-step.kind-error .sp-cu-step-icon { color: var(--agi-ext-danger-text); }
  .sp-cu-step.kind-final .sp-cu-step-icon { color: var(--agi-ext-success-text); }
  .sp-cu-step.kind-screenshot .sp-cu-step-icon { color: var(--agi-ext-text-muted); }

  /* P2-7: Usage meter */
  .sp-cu-usage-meter {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 5px 14px;
    border-bottom: 1px solid var(--agi-ext-border);
    font-size: var(--type-caption-size);
    color: var(--agi-ext-text-muted);
    flex-shrink: 0;
  }

  .sp-cu-usage-steps {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .sp-cu-usage-bar-track {
    width: 60px;
    height: 4px;
    background: var(--agi-ext-border);
    border-radius: var(--corner-detail);
    overflow: hidden;
  }

  .sp-cu-usage-bar-fill {
    height: 100%;
    background: var(--agi-ext-accent);
    border-radius: var(--corner-detail);
    transition: width var(--duration-quick);
    width: 0%;
  }

  .sp-cu-usage-tokens {
    margin-left: auto;
    white-space: nowrap;
  }

  /* Ask-before-acting pending card */
  .sp-cu-approval {
    margin: 8px 14px;
    padding: 10px 12px;
    background: var(--agi-ext-warning-bg);
    border: 1px solid var(--agi-ext-warning-border);
    border-radius: var(--corner-field);
    font-size: var(--type-caption-size);
  }

  /* Timed out and auto-denied. Drops the warning tint so it reads as settled
     history rather than a decision still waiting on the user. */
  .sp-cu-approval.expired {
    background: transparent;
    border-color: var(--agi-ext-border);
  }

  .sp-cu-approval.expired .sp-cu-approval-allow,
  .sp-cu-approval.expired .sp-cu-approval-task,
  .sp-cu-approval.expired .sp-cu-approval-deny {
    cursor: not-allowed;
    color: var(--agi-ext-text-muted);
    background: var(--agi-ext-hover);
    border-color: var(--agi-ext-border-control);
  }

  .sp-cu-approval-title {
    font-weight: 600;
    color: var(--agi-ext-text);
    margin-bottom: 4px;
  }

  .sp-cu-approval-details {
    color: var(--agi-ext-text-muted);
    font-size: var(--type-caption-size);
    margin-bottom: 8px;
  }
  .sp-cu-approval-details summary { cursor: pointer; }
  .sp-cu-approval-details code {
    display: block;
    margin-top: 4px;
    white-space: pre-wrap;
    word-break: break-all;
  }

  .sp-cu-approval-desc {
    color: var(--agi-ext-text-muted);
    font-size: var(--type-caption-size);
    margin-bottom: 8px;
    /* Same content shape as .sp-cu-step-detail (tool args and URLs), so it needs
       the same guards. Without word-break an approval prompt for a long URL
       pushed its own Allow/Skip buttons out of the card, the user could read
       what they were approving OR press the button, not both. Capped and
       scrollable rather than clipped: an approval must stay fully readable. */
    white-space: pre-wrap;
    word-break: break-word;
    max-height: 120px;
    overflow-y: auto;
  }

  .sp-cu-approval-btns {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .sp-cu-approval-allow {
    background: var(--agi-ext-primary);
    color: var(--agi-ext-on-primary);
    border: 1px solid var(--agi-ext-border-control);
    border-radius: var(--corner-control);
    padding: 4px 14px;
    font-size: var(--type-caption-size);
    font-weight: 500;
    cursor: pointer;
  }

  .sp-cu-approval-task,
  .sp-cu-approval-deny {
    background: none;
    border: 1px solid var(--agi-ext-border-control);
    color: var(--agi-ext-text-muted);
    border-radius: var(--corner-control);
    padding: 4px 14px;
    font-size: var(--type-caption-size);
    cursor: pointer;
  }

  .sp-cu-approval-allow:hover:not(:disabled) {
    background: var(--agi-ext-primary-hover);
  }

  .sp-cu-approval-task:hover:not(:disabled) {
    border-color: var(--agi-ext-accent);
    color: var(--agi-ext-text);
  }

  .sp-cu-approval-deny:hover:not(:disabled) {
    border-color: var(--agi-ext-danger-border);
    color: var(--agi-ext-danger-text);
  }
  .sp-cu-approval-allow:disabled,
  .sp-cu-approval-task:disabled,
  .sp-cu-approval-deny:disabled { color: var(--agi-ext-text-muted); background: var(--agi-ext-hover); cursor: not-allowed; }

  /* Auth status chip in controls bar */
  .sp-cu-auth-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 2px 8px;
    border-radius: var(--corner-menu);
    font-size: var(--type-label-size);
    font-weight: 500;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .sp-cu-auth-chip.authed {
    background: var(--agi-ext-success-bg);
    color: var(--agi-ext-success-text);
    border: 1px solid var(--agi-ext-success-border);
  }

  .sp-cu-auth-chip.unauthed {
    background: var(--agi-ext-warning-bg);
    color: var(--agi-ext-warning-text);
    border: 1px solid var(--agi-ext-warning-border);
  }

  .sp-cu-auth-dot {
    width: 5px;
    height: 5px;
    border-radius: var(--corner-pill);
    flex-shrink: 0;
  }

  .sp-cu-auth-chip.authed .sp-cu-auth-dot {
    background: var(--agi-ext-success);
  }

  .sp-cu-auth-chip.unauthed .sp-cu-auth-dot {
    background: var(--agi-ext-warning);
  }

  .sp-browser-turn {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 6px 0;
  }
  .sp-browser-turn:empty { display: none; }
  .sp-browser-turn .sp-cu-approval { margin: 0; }
  .sp-browser-frames-nav { display: flex; align-items: center; gap: 8px; color: var(--agi-ext-text-muted); font-size: var(--type-caption-size); }
  .sp-browser-frames-nav button { min-width: 32px; min-height: 32px; color: inherit; background: transparent; border: 0; cursor: pointer; font: inherit; }
  .sp-browser-frames-nav button:disabled { opacity: .4; cursor: default; }
  .sp-browser-frames .sp-cu-screenshot {
    width: 100%;
    max-width: 320px;
    margin: 0;
  }
  .sp-browser-turn__bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    color: var(--agi-ext-text-muted);
    font-size: var(--type-caption-size);
    line-height: var(--type-caption-height);
  }
  .sp-browser-turn__bar[hidden] { display: none; }
  .sp-browser-turn__notice { flex: 1 1 160px; min-width: 0; color: var(--agi-ext-text); }
  .sp-browser-turn__notice:empty { display: none; }
  .sp-browser-turn__error { color: var(--agi-ext-danger-text); }
  .sp-browser-turn__error:empty { display: none; }
  /* A site, start or history card waits on the person like the step card above, so it takes the
     same frame instead of reading as loose transcript text under a rule. */
  .sp-agent-approval.sp-browser-grant {
    margin-top: 0;
    padding: 10px 12px;
    border: 1px solid var(--agi-ext-warning-border);
    border-radius: var(--corner-field);
    background: var(--agi-ext-warning-bg);
  }
  .sp-browser-grant .sp-agent-approval__summary { font-weight: 600; }
  .sp-browser-grant:focus:not(:focus-visible) { outline: none; }
  .sp-browser-grant__body { color: var(--agi-ext-text-muted); }
  .sp-browser-grant__goal {
    color: var(--agi-ext-text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    max-height: 9em;
    overflow-y: auto;
  }
  @media (pointer: coarse) {
    .sp-browser-turn .sp-cu-takeover-btn,
    .sp-browser-grant .sp-agent-approval__button {
      min-height: 44px;
    }
  }
`;

const TOOL_EMOJI: Record<string, string> = {
  screenshot: '\u{1F4F8}', // camera
  click: '\u{1F5B1}', // mouse
  scroll: '\u{1F4DC}', // scroll
  type: '\u{2328}', // keyboard
  select_option: '\u{25BE}',
  read_dom: '\u{1F4C4}', // document
  navigate: '\u{1F310}', // globe
  find: '\u{1F50D}', // magnifier
  download_file: '\u{2B07}', // down arrow
  read_console: '\u{1F5A5}', // desktop computer
  read_network: '\u{1F517}', // link
};

const KIND_EMOJI: Record<string, string> = {
  tool_call: '\u{25B6}', // play
  tool_result: '\u{2713}', // check
  error: '\u{26A0}', // warning
  final: '\u{2713}\u{2713}', // double check
  screenshot: '\u{1F4F8}', // camera
  user_guidance: '+',
};

export type AutofillOutcome = 'escalation' | 'success' | 'error';

/** `run_stopped` reports the end of a browser-control run, not an autofill. */
export type PanelNoticeKind = AutofillOutcome | 'run_stopped' | 'handoff' | 'browser_error';

const BANNER_PRESENTATION: Record<PanelNoticeKind, { title: string; icon: string; style: string }> =
  {
    escalation: {
      title: 'Autofill stalled, switching to computer use',
      icon: '\u{26A1}', // lightning bolt
      style: 'escalation',
    },
    success: {
      title: 'Autofill complete',
      icon: '\u{2713}', // check mark
      style: 'success',
    },
    error: {
      title: 'Autofill could not run',
      icon: '\u{26A0}', // warning sign
      style: 'error',
    },
    browser_error: {
      title: 'Browser task could not run',
      icon: '\u{26A0}',
      style: 'error',
    },
    run_stopped: {
      title: 'Browser control stopped',
      icon: '\u{25A0}', // filled square
      style: 'error',
    },
    handoff: {
      title: 'Your turn',
      icon: '\u{270B}',
      style: 'escalation',
    },
  };

/**
 * User-facing copy for each way a run can end. The background broadcasts a
 * machine reason on `AGI_CU_STATE`; without this the panel silently dropped
 * back to idle and the user was never told why the agent stopped driving.
 */
const CANCELLATION_REASON_COPY: Record<string, string> = {
  account_changed:
    'The signed-in AGI Cloud account changed, so the run was stopped. Sign in again and start the task again to continue.',
  auth_unavailable:
    'AGI could not confirm your AGI Cloud sign-in, so the run was stopped to be safe. Check your connection and start the task again.',
  debugger_detached:
    'You dismissed Chrome’s browser-debugging bar for this tab, so the run was stopped. Start the task again to let AGI continue; Chrome shows the bar while it has control.',
  panel_closed: 'The side panel closed, so the run was stopped.',
  site_access_withdrawn:
    'Access to this site was withdrawn, so the run was stopped. The site was removed from your approved sites, its browser control was revoked, or your administrator blocked it. Approve the site again in the Computer use tab, then start the task again.',
  site_blocked_by_user:
    'The page moved to a site you blocked, so the run was stopped before acting. Unblock the site in the extension options if you want AGI to work there.',
  site_blocked_by_policy:
    'The page moved to a site your administrator’s policy does not allow, so the run was stopped before acting.',
  site_declined:
    'You did not allow AGI to work on the site the page moved to, so the run was stopped.',
  site_local_page:
    'The page moved to a local or private-network page that has not been approved, so the run was stopped before acting.',
  site_not_approved:
    'The page moved to a site AGI has not been given access to, so the run was stopped before acting. Turn on “Let AGI work on any website” and start the task again.',
  superseded: 'A newer run replaced this one.',
  tab_intent_changed:
    'The tab left the page this run was approved for, so the run was stopped before acting. Go back to that page and start the task again.',
  tab_removed: 'The tab this run was driving was closed.',
  takeover_expired: `The page was not handed back within ${USER_TAKEOVER_MAX_MINUTES} minutes, so the task ended and AGI let go of the tab. Start the task again to continue.`,
  user_cleared: 'The run was stopped when the log was cleared.',
  user_stopped: 'You stopped the run.',
  [WORKER_RESTARTED_REASON]:
    'Chrome stopped the extension in the background, so this task ended and nothing more will happen on the page. Start the task again to continue.',
};

export function describeCancellationReason(reason: unknown): string | null {
  return typeof reason === 'string' ? (CANCELLATION_REASON_COPY[reason] ?? null) : null;
}

/**
 * How long the panel waits for any sign of life from an owned run before it
 * asks the background whether the run still exists. MV3 evicts the service
 * worker, and an evicted worker emits no terminal event, so without this the
 * controls bar reads "agent running" forever.
 */
const RUN_ACTIVITY_TIMEOUT_MS = 90_000;
const RUN_COMMAND_TIMEOUT_MS = 15_000;

const STOP_REFUSED_MESSAGE =
  'The run could not be stopped and may still be driving the tab. Close the tab to be certain.';
const GUIDANCE_REFUSED_MESSAGE = 'The details could not be added. Try again, or use Stop.';
const GUIDANCE_NOT_APPLIED_MESSAGE = 'The task already finished, so these details weren’t used.';
const RUN_LOST_MESSAGE =
  'The background service stopped reporting on this run, so it is no longer being tracked here.';
const RUN_STATE_UNAVAILABLE_MESSAGE =
  'Browser task status is unavailable. The task may still be running. Use Stop to try again.';
const RUN_RECOVERED_MESSAGE =
  'A browser-control run started before this panel was reopened is still active. Use Stop to end it.';

export type ComputerUseTaskSite =
  { kind: 'none' | 'restricted' } | { kind: 'ready' | 'needs-approval'; origin: string };

export type ComputerUseApprovalDecision = 'allow' | 'allow-for-task' | 'skip';

export interface BrowserApprovalCardOptions {
  toolName: string;
  /** The question the person reads; a plain sentence naming the control and the site. */
  title?: string;
  /** The label of the approving button; the other is Skip. */
  allowLabel?: string;
  description: string;
  /** Technical detail of the target (the selector the step was given), shown folded under the card. */
  details?: string;
  canAllowForTask: boolean;
  upload?: { binding: BrowserUploadBinding; assertCurrent: () => void | Promise<void> };
  isCurrent: (binding: BrowserUploadBinding) => boolean;
  onSettled?: (restoreFocus: boolean) => void;
  /** `denied` is true only when the person pressed the deny button: a dismissed or expired card is not a no. */
  resolve: (
    decision: ComputerUseApprovalDecision,
    upload?: BrowserUploadedFileMetadata[],
    denied?: boolean,
  ) => void;
}

export interface BrowserApprovalCard {
  element: HTMLElement;
  dismiss: () => void;
  focus: () => void;
}

let approvalCardSequence = 0;

export function buildBrowserApprovalCard(options: BrowserApprovalCardOptions): BrowserApprovalCard {
  const { description, canAllowForTask, resolve, upload } = options;
  const question = options.title ?? 'Approve this step?';
  const approvalId = ++approvalCardSequence;
  const card = document.createElement('div');
  card.className = 'sp-cu-approval';
  card.setAttribute('role', 'alertdialog');
  card.setAttribute('aria-labelledby', `sp-cu-approval-title-${approvalId}`);
  card.setAttribute('aria-describedby', `sp-cu-approval-desc-${approvalId}`);

  const cardTitle = document.createElement('div');
  cardTitle.className = 'sp-cu-approval-title';
  cardTitle.id = `sp-cu-approval-title-${approvalId}`;
  cardTitle.textContent = question;

  const cardDesc = document.createElement('div');
  cardDesc.className = 'sp-cu-approval-desc';
  cardDesc.id = `sp-cu-approval-desc-${approvalId}`;
  cardDesc.textContent = description;

  const btns = document.createElement('div');
  btns.className = 'sp-cu-approval-btns';

  const allowBtn = document.createElement('button');
  allowBtn.className = 'sp-cu-approval-allow';
  allowBtn.textContent = options.allowLabel ?? 'Allow';

  const allowForTaskBtn = document.createElement('button');
  allowForTaskBtn.className = 'sp-cu-approval-task';
  allowForTaskBtn.textContent = 'Allow for this task';
  allowForTaskBtn.title = 'Allow this kind of step without asking again until this task ends.';

  const denyBtn = document.createElement('button');
  denyBtn.className = 'sp-cu-approval-deny';
  denyBtn.textContent = 'Skip';

  let settled = false;
  // The buttons that grant something are disabled for the arming delay, visibly, so a press in that
  // moment is refused with a sign and not swallowed. Their handlers are attached before the card is
  // shown; only the delay stands between a press and its effect.
  const armed = startApprovalArming(() => {
    for (const grant of [allowBtn, allowForTaskBtn]) {
      if (!settled && !(upload && grant === allowBtn)) grant.disabled = false;
      grant.removeAttribute('aria-busy');
    }
  });
  let inspecting = false;
  let inspectionStarted = false;
  let selectedFiles: File[] = [];
  const uploadController = new AbortController();
  const fileInput = upload ? document.createElement('input') : null;
  const filePreview = upload ? document.createElement('div') : null;
  if (upload && fileInput && filePreview) {
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.className = 'sp-cu-upload-picker';
    fileInput.setAttribute('aria-label', 'Choose files to upload');
    filePreview.className = 'sp-cu-approval-desc';
    filePreview.setAttribute('aria-live', 'polite');
    cardTitle.textContent = 'Approve file upload';
    cardDesc.textContent = `${description}\n\nAllow sends the selected files to AGI Cloud for inspection, then sends their approved contents to ${new URL(upload.binding.tabUrl).origin}. Choosing files sends nothing.`;
    allowBtn.disabled = true;
    fileInput.addEventListener('change', () => {
      selectedFiles = Array.from(fileInput.files ?? []);
      filePreview.textContent = selectedFiles
        .map((file) => `${file.name} · ${new Intl.NumberFormat().format(file.size)} bytes`)
        .join('\n');
      allowBtn.disabled = selectedFiles.length === 0 || inspecting || settled;
    });
  }
  const expiry = setTimeout(() => {
    if (settled) return;
    const shouldRestoreFocus = card.contains(document.activeElement);
    settled = true;
    options.onSettled?.(false);
    uploadController.abort();
    selectedFiles = [];
    if (fileInput) {
      fileInput.disabled = true;
      fileInput.value = '';
    }
    clearTimeout(expiry);
    card.classList.add('expired');
    card.setAttribute('role', 'status');
    allowBtn.disabled = true;
    allowForTaskBtn.disabled = true;
    denyBtn.disabled = true;
    cardTitle.textContent = `Skipped (no response): ${question}`;
    cardDesc.textContent = upload
      ? `This approval expired. No file was sent to the website.${inspectionStarted ? ' Files may already have reached AGI Cloud for inspection.' : ''}`
      : `No answer came within ${APPROVAL_TIMEOUT_MS / 60_000} minutes, so this action was skipped.`;
    if (shouldRestoreFocus) {
      card.tabIndex = -1;
      card.focus();
    }
    resolve('skip');
  }, APPROVAL_TIMEOUT_MS);

  function cleanup(
    decision: ComputerUseApprovalDecision,
    metadata?: BrowserUploadedFileMetadata[],
    denied = false,
  ): void {
    if (settled) return;
    const shouldRestoreFocus = card.contains(document.activeElement);
    settled = true;
    uploadController.abort();
    selectedFiles = [];
    if (fileInput) fileInput.value = '';
    clearTimeout(expiry);
    if (upload && decision === 'skip' && inspectionStarted) {
      card.classList.add('expired');
      card.setAttribute('role', 'status');
      cardTitle.textContent = 'File upload skipped';
      cardDesc.textContent =
        'No file was sent to the website. Files may already have reached AGI Cloud for inspection.';
      allowBtn.disabled = true;
      denyBtn.disabled = true;
      if (fileInput) fileInput.disabled = true;
      if (shouldRestoreFocus) {
        card.tabIndex = -1;
        card.focus();
      }
    } else {
      card.remove();
    }
    options.onSettled?.(shouldRestoreFocus && !card.isConnected);
    if (denied) resolve(decision, metadata, true);
    else resolve(decision, metadata);
  }
  const dismiss = (): void => cleanup('skip');

  allowBtn.addEventListener('click', () => {
    if (!armed()) return;
    if (!upload) {
      cleanup('allow');
      return;
    }
    if (settled || inspecting || selectedFiles.length === 0) return;
    inspecting = true;
    allowBtn.disabled = true;
    if (fileInput) fileInput.disabled = true;
    cardDesc.textContent =
      'Inspecting your approved files with AGI Cloud. They have not been sent to the website yet.';
    void (async () => {
      try {
        const assertCurrent = async (): Promise<void> => {
          if (settled || uploadController.signal.aborted || !options.isCurrent(upload.binding))
            throw new Error('The file upload approval is no longer current.');
          await upload.assertCurrent();
          if (settled || uploadController.signal.aborted)
            throw new Error('The file upload approval is no longer current.');
        };
        await assertCurrent();
        inspectionStarted = true;
        const metadata = await uploadSelectedUserFiles(selectedFiles, upload.binding, {
          signal: uploadController.signal,
          assertCurrent,
        });
        await assertCurrent();
        cleanup('allow', metadata);
      } catch (error) {
        if (settled) return;
        inspecting = false;
        allowBtn.disabled = true;
        if (fileInput) fileInput.disabled = true;
        card.classList.add('expired');
        cardTitle.textContent = 'File upload skipped';
        cardDesc.textContent = `${error instanceof Error ? error.message : 'File inspection failed.'} No file was sent to the website.${inspectionStarted ? ' Files may already have reached AGI Cloud for inspection.' : ''}`;
        settled = true;
        options.onSettled?.(false);
        clearTimeout(expiry);
        uploadController.abort();
        selectedFiles = [];
        if (fileInput) fileInput.value = '';
        denyBtn.disabled = true;
        card.setAttribute('role', 'status');
        resolve('skip');
      }
    })();
  });
  denyBtn.addEventListener('click', () => cleanup('skip', undefined, true));
  // Disabled, not merely ignored, until the card has been up long enough for a press to be meant.
  for (const grant of [allowBtn, allowForTaskBtn]) {
    grant.disabled = true;
    grant.setAttribute('aria-busy', 'true');
  }
  allowForTaskBtn.addEventListener('click', () => {
    if (armed() && !upload) cleanup('allow-for-task');
  });

  btns.appendChild(allowBtn);
  if (canAllowForTask && !upload) btns.appendChild(allowForTaskBtn);
  btns.appendChild(denyBtn);
  card.appendChild(cardTitle);
  card.appendChild(cardDesc);
  if (options.details) {
    const details = document.createElement('details');
    details.className = 'sp-cu-approval-details';
    const summary = document.createElement('summary');
    summary.textContent = 'Details';
    const code = document.createElement('code');
    code.textContent = options.details;
    details.append(summary, code);
    card.appendChild(details);
  }
  if (fileInput && filePreview) {
    card.appendChild(fileInput);
    card.appendChild(filePreview);
  }
  card.appendChild(btns);

  return {
    element: card,
    dismiss,
    focus: () => {
      card.tabIndex = -1;
      card.focus();
    },
  };
}

export interface ComputerUsePanelAPI {
  panelEl: HTMLElement;
  appendStep(step: AgentLoopStep): void;
  showHandoffBanner(reason: string, kind?: PanelNoticeKind): void;
  hideHandoffBanner(): void;
  clearLog(): void;
  /** Resolve every approval card still waiting as skipped and remove it. */
  dismissApprovals(): void;
  isAskBeforeActing(): boolean;
  showApprovalCard(
    toolName: string,
    description: string,
    canAllowForTask: boolean,
    resolve: (
      decision: ComputerUseApprovalDecision,
      upload?: BrowserUploadedFileMetadata[],
      denied?: boolean,
    ) => void,
    upload?: { binding: BrowserUploadBinding; assertCurrent: () => void | Promise<void> },
    wording?: { title?: string; allowLabel?: string },
  ): void;
  onRunAutofill(handler: () => void): void;
  onStartTask(handler: (goal: string) => void): void;
  onApproveSite(handler: (origin: string) => void): void;
  setTaskSite(site: ComputerUseTaskSite): void;
  focusTask(): void;
  updateUsageMeter(usage: AgentLoopUsage): void;
  refreshAuthChip(): void;
  setRunState(running: boolean, runId?: string, generation?: number): void;
  setPaused(paused: boolean, reason?: string): void;
  ownsRun(runId: unknown): boolean;
  acceptsRunWindow(windowId: unknown): boolean;
  noteRunActivity(): void;
  confirmRunState(): void;
}

export function buildComputerUsePanel(): ComputerUsePanelAPI {
  const panelEl = document.createElement('div');
  panelEl.id = 'sp-cu-panel';

  const banner = document.createElement('div');
  banner.className = 'sp-cu-banner';

  const bannerIcon = document.createElement('div');
  bannerIcon.className = 'sp-cu-banner-icon';
  bannerIcon.textContent = '';

  const bannerText = document.createElement('div');
  bannerText.className = 'sp-cu-banner-text';

  const bannerTitle = document.createElement('div');
  bannerTitle.className = 'sp-cu-banner-title';
  bannerTitle.textContent = '';

  const bannerSub = document.createElement('div');
  bannerSub.className = 'sp-cu-banner-sub';
  bannerSub.textContent = '';

  bannerText.appendChild(bannerTitle);
  bannerText.appendChild(bannerSub);
  banner.appendChild(bannerIcon);
  banner.appendChild(bannerText);
  panelEl.appendChild(banner);

  const controls = document.createElement('div');
  controls.className = 'sp-cu-controls';

  const controlsLabel = document.createElement('span');
  controlsLabel.className = 'sp-cu-controls-label';
  controlsLabel.textContent = 'AGI Cloud • powered by AGI';

  const MODE_COPY: Record<BrowserPermissionMode, { label: string; tooltip: string }> = {
    ask: { label: t('spAutonomyAskFirst'), tooltip: t('spAutonomyAskFirstTooltip') },
    auto: { label: t('spAutonomyAuto'), tooltip: t('spAutonomyAutoTooltip') },
    yolo: { label: t('spAutonomyYolo'), tooltip: t('spAutonomyYoloTooltip') },
  };

  const askLabel = document.createElement('label');
  askLabel.className = 'sp-cu-ask-toggle';

  const modeSelect = document.createElement('select');
  modeSelect.id = 'sp-cu-mode-select';
  modeSelect.setAttribute('aria-label', t('spAutonomyMenuHeading'));
  for (const mode of ['auto', 'ask', 'yolo'] as const) {
    const option = document.createElement('option');
    option.value = mode;
    option.textContent = MODE_COPY[mode].label;
    // YOLO is shown only while an unattended run holds it; it is not offered as a choice.
    option.hidden = mode === 'yolo';
    modeSelect.appendChild(option);
  }

  const showMode = (mode: BrowserPermissionMode): void => {
    modeSelect.value = mode;
    askLabel.title = MODE_COPY[mode].tooltip;
  };
  showMode(DEFAULT_BROWSER_PERMISSION_MODE);

  let modeMutation = 0;
  chrome.storage?.local?.get(ASK_BEFORE_ACTING_KEY, (items) => {
    if (chrome.runtime?.lastError) return;
    if (modeMutation !== 0) return;
    showMode(readBrowserPermissionMode(items?.[ASK_BEFORE_ACTING_KEY]));
  });

  chrome.storage?.onChanged?.addListener((changes, area) => {
    if (area !== 'local' || !(ASK_BEFORE_ACTING_KEY in changes)) return;
    if (modeSelect.disabled) return;
    showMode(readBrowserPermissionMode(changes[ASK_BEFORE_ACTING_KEY]?.newValue));
  });

  modeSelect.addEventListener('change', () => {
    const previous = askLabel.title;
    const previousMode = (Object.keys(MODE_COPY) as BrowserPermissionMode[]).find(
      (mode) => MODE_COPY[mode].tooltip === previous,
    );
    const next = modeSelect.value as BrowserPermissionMode;
    const mutation = ++modeMutation;
    modeSelect.disabled = true;
    askLabel.title = MODE_COPY[next].tooltip;
    void (async () => {
      try {
        await chrome.storage.local.set({
          [ASK_BEFORE_ACTING_KEY]: browserPermissionModeToStored(next),
        });
      } catch {
        if (modeMutation === mutation && previousMode) showMode(previousMode);
        showHandoffBanner(
          'The permission mode could not be saved. The previous setting is still active.',
          'error',
        );
      } finally {
        if (modeMutation === mutation) modeSelect.disabled = false;
      }
    })();
  });

  askLabel.appendChild(modeSelect);

  const clearBtn = document.createElement('button');
  clearBtn.className = 'sp-cu-clear-btn';
  clearBtn.textContent = 'Clear';

  const runAutofillBtn = document.createElement('button');
  runAutofillBtn.className = 'sp-cu-run-btn';
  runAutofillBtn.textContent = 'Run Autofill';
  runAutofillBtn.title =
    'Detect and fill this job application form. If the fast-path stalls, the agent loop takes over.';
  let _runAutofillHandler: (() => void) | null = null;
  runAutofillBtn.addEventListener('click', () => {
    if (_runAutofillHandler) _runAutofillHandler();
  });

  const stopBtn = document.createElement('button');
  stopBtn.className = 'sp-cu-stop-btn';
  stopBtn.textContent = 'Stop';
  stopBtn.title = 'Stop the active computer-use run';
  stopBtn.setAttribute('aria-label', 'Stop computer use');

  const takeOverBtn = document.createElement('button');
  takeOverBtn.type = 'button';
  takeOverBtn.className = 'sp-cu-takeover-btn';
  takeOverBtn.textContent = 'Take over';
  takeOverBtn.title = t('spBrowserTakeOverTitle', [USER_TAKEOVER_MAX_MINUTES]);
  takeOverBtn.hidden = true;

  const continueBtn = document.createElement('button');
  continueBtn.type = 'button';
  continueBtn.className = 'sp-cu-run-btn';
  continueBtn.textContent = 'Continue';
  continueBtn.title = 'Hand the page back so AGI continues the task';
  continueBtn.hidden = true;
  let paused = false;

  let activeRunId: string | null = null;
  let activeRunGeneration = 0;
  let runStateRevision = 0;
  let cancellationPending = false;
  let panelClosed = false;
  let hostWindowId: number | undefined;
  const hostWindow = assistantHostWindowId()
    .then((windowId) => {
      hostWindowId = windowId;
      return windowId;
    })
    .catch(() => undefined);
  const pendingApprovals = new Set<() => void>();
  const dismissPendingApprovals = (): void => {
    for (const dismiss of [...pendingApprovals]) dismiss();
  };
  let runActivityTimer: ReturnType<typeof setTimeout> | null = null;

  function clearRunActivityWatchdog(): void {
    if (!runActivityTimer) return;
    clearTimeout(runActivityTimer);
    runActivityTimer = null;
  }

  function armRunActivityWatchdog(): void {
    clearRunActivityWatchdog();
    runActivityTimer = setTimeout(() => {
      void reconcileRunState();
    }, RUN_ACTIVITY_TIMEOUT_MS);
  }

  function setRunState(running: boolean, runId?: string, generation?: number): void {
    if (panelClosed) return;
    if (
      running &&
      generation !== undefined &&
      Number.isSafeInteger(generation) &&
      generation < activeRunGeneration
    ) {
      return;
    }
    if (!running && runId && activeRunId && activeRunId !== runId) return;
    if (
      !running ||
      (runId && runId !== activeRunId) ||
      (generation !== undefined && generation > activeRunGeneration)
    ) {
      dismissPendingApprovals();
    }
    runStateRevision += 1;
    cancellationPending = false;
    if (running && runId && runId !== activeRunId) guidanceNotice.hidden = true;
    activeRunId = running && runId ? runId : running ? activeRunId : null;
    if (running && generation !== undefined && Number.isSafeInteger(generation)) {
      activeRunGeneration = Math.max(activeRunGeneration, generation);
    }
    runAutofillBtn.disabled = running;
    taskRunning = running;
    renderTaskSite();
    stopBtn.disabled = false;
    stopBtn.textContent = 'Stop';
    stopBtn.classList.toggle('visible', running);
    if (running) paused = false;
    renderTakeover();
    renderGuidance();
    controlsLabel.textContent = running
      ? 'AGI Cloud • agent running'
      : 'AGI Cloud • powered by AGI';
    if (running) {
      armRunActivityWatchdog();
    } else {
      clearRunActivityWatchdog();
    }
  }

  function renderTakeover(): void {
    const running = activeRunId !== null;
    takeOverBtn.hidden = !running || paused;
    continueBtn.hidden = !running || !paused;
    takeOverBtn.disabled = false;
    continueBtn.disabled = false;
  }

  function setPaused(next: boolean, reason?: string): void {
    if (!activeRunId) return;
    paused = next;
    renderTakeover();
    if (next) {
      showHandoffBanner(
        `${reason ?? 'AGI needs you to use this page.'} Choose Continue when you are done.`,
        'handoff',
      );
      continueBtn.focus();
    } else {
      hideHandoffBanner();
    }
  }

  async function sendTakeover(type: 'PAUSE_COMPUTER_USE' | 'RESUME_COMPUTER_USE'): Promise<void> {
    const runId = activeRunId;
    if (!runId) return;
    takeOverBtn.disabled = true;
    continueBtn.disabled = true;
    let response: ComputerUseCommandResponse | null = null;
    try {
      response = (await chrome.runtime.sendMessage({ type, runId })) as ComputerUseCommandResponse;
    } catch {
      response = null;
    }
    renderTakeover();
    if (response?.success !== true) {
      showHandoffBanner(
        response?.error ??
          (type === 'PAUSE_COMPUTER_USE'
            ? 'AGI could not hand you the page. Use Stop to end the run.'
            : 'AGI could not take the page back. Try Continue again, or use Stop.'),
        'error',
      );
    }
  }

  takeOverBtn.addEventListener('click', () => {
    void sendTakeover('PAUSE_COMPUTER_USE');
  });
  continueBtn.addEventListener('click', () => {
    void sendTakeover('RESUME_COMPUTER_USE');
  });

  function ownsRun(runId: unknown): boolean {
    return typeof runId === 'string' && activeRunId === runId;
  }

  function acceptsRunWindow(windowId: unknown): boolean {
    return typeof windowId !== 'number' || windowId === hostWindowId;
  }

  function noteRunActivity(): void {
    if (!activeRunId) return;
    armRunActivityWatchdog();
  }

  async function requestRunCommand(
    message: GetComputerUseStateMessage | CancelComputerUseMessage,
  ): Promise<ComputerUseCommandResponse | null> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      const response: unknown = await Promise.race([
        chrome.runtime.sendMessage(message),
        new Promise<null>((resolve) => {
          timeout = setTimeout(() => resolve(null), RUN_COMMAND_TIMEOUT_MS);
        }),
      ]);
      return response && typeof response === 'object' && !Array.isArray(response)
        ? (response as ComputerUseCommandResponse)
        : null;
    } catch {
      return null;
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }

  async function readBackgroundRunState(): Promise<ComputerUseCommandResponse | null> {
    return requestRunCommand({ type: 'GET_COMPUTER_USE_STATE' });
  }

  /**
   * Reconciles the panel against the background after a silence. An MV3 worker
   * evicted mid-run never sends a terminal event, so the panel must ask rather
   * than keep claiming the agent is running.
   */
  async function reconcileRunState(): Promise<void> {
    const runId = activeRunId;
    const generation = activeRunGeneration;
    const revision = runStateRevision;
    if (!runId) return;
    const state = await readBackgroundRunState();
    if (
      panelClosed ||
      activeRunId !== runId ||
      activeRunGeneration !== generation ||
      runStateRevision !== revision ||
      cancellationPending
    )
      return;
    if (!state || state.success !== true || typeof state.running !== 'boolean') {
      showHandoffBanner(RUN_STATE_UNAVAILABLE_MESSAGE, 'error');
      armRunActivityWatchdog();
      return;
    }
    if (
      state.running === true &&
      state.runId === runId &&
      (state.runGeneration === undefined || state.runGeneration === generation)
    ) {
      armRunActivityWatchdog();
      return;
    }
    setRunState(false, runId);
    showHandoffBanner(RUN_LOST_MESSAGE, 'run_stopped');
  }

  /**
   * A run outlives the panel document that started it. On boot, adopt whatever
   * the background is still driving so Stop is reachable instead of the panel
   * showing idle over a live run.
   */
  async function adoptBackgroundRun(): Promise<void> {
    if (activeRunId || panelClosed) return;
    const generation = activeRunGeneration;
    const revision = runStateRevision;
    const [state, windowId] = await Promise.all([readBackgroundRunState(), hostWindow]);
    if (state?.success !== true || state.running !== true || typeof state.runId !== 'string')
      return;
    if (typeof state.windowId === 'number' && state.windowId !== windowId) return;
    if (
      panelClosed ||
      activeRunId ||
      activeRunGeneration !== generation ||
      runStateRevision !== revision
    )
      return;
    setRunState(
      true,
      state.runId,
      typeof state.runGeneration === 'number' ? state.runGeneration : undefined,
    );
    if (!ownsRun(state.runId)) return;
    showHandoffBanner(RUN_RECOVERED_MESSAGE, 'run_stopped');
    if (state.paused === true) setPaused(true, state.pauseReason);
  }

  async function requestCancellation(
    reason: 'panel_closed' | 'user_cleared' | 'user_stopped',
  ): Promise<void> {
    const runId = activeRunId;
    const generation = activeRunGeneration;
    const revision = runStateRevision;
    if (!runId || cancellationPending || panelClosed) return;
    cancellationPending = true;
    dismissPendingApprovals();
    clearRunActivityWatchdog();
    stopBtn.disabled = true;
    stopBtn.textContent = 'Stopping…';
    const response = await requestRunCommand({
      type: 'CANCEL_COMPUTER_USE',
      runId,
      reason,
    });
    if (
      panelClosed ||
      activeRunId !== runId ||
      activeRunGeneration !== generation ||
      runStateRevision !== revision
    )
      return;
    cancellationPending = false;
    const cancellation = (
      response && typeof response === 'object' ? response : {}
    ) as ComputerUseCommandResponse;
    if (cancellation.success === true && cancellation.running === false) {
      setRunState(false, runId);
      return;
    }
    stopBtn.disabled = false;
    stopBtn.textContent = 'Stop';
    showHandoffBanner(cancellation.error ?? STOP_REFUSED_MESSAGE, 'run_stopped');
    armRunActivityWatchdog();
  }

  stopBtn.addEventListener('click', () => {
    void requestCancellation('user_stopped');
  });
  clearBtn.addEventListener('click', () => {
    clearLog();
    void requestCancellation('user_cleared');
  });
  window.addEventListener('pagehide', () => {
    panelClosed = true;
    runStateRevision += 1;
    dismissPendingApprovals();
    clearRunActivityWatchdog();
    const runId = activeRunId;
    if (!runId) return;
    activeRunId = null;
    const closing: CancelComputerUseMessage = {
      type: 'CANCEL_COMPUTER_USE',
      runId,
      reason: 'panel_closed',
      ...(hostWindowId === undefined ? {} : { windowId: hostWindowId }),
    };
    void chrome.runtime.sendMessage(closing);
  });

  void adoptBackgroundRun();

  const authChip = document.createElement('span');
  authChip.className = 'sp-cu-auth-chip unauthed';
  authChip.setAttribute('aria-live', 'polite');
  authChip.setAttribute('title', 'Cloud auth status');
  const authDot = document.createElement('span');
  authDot.className = 'sp-cu-auth-dot';
  const authLabel = document.createElement('span');
  authLabel.textContent = 'Checking…';
  authChip.appendChild(authDot);
  authChip.appendChild(authLabel);

  let authChipRequest = 0;
  function refreshAuthChip(): void {
    const request = ++authChipRequest;
    getAuthToken()
      .then((token) => {
        if (panelClosed || authChipRequest !== request) return;
        if (token) {
          authChip.className = 'sp-cu-auth-chip authed';
          authLabel.textContent = 'Signed in';
          authChip.title = 'Cloud token present, agent can run.';
        } else {
          authChip.className = 'sp-cu-auth-chip unauthed';
          authLabel.textContent = 'Sign in required';
          authChip.title = 'Sign in to AGI Cloud from the extension drawer to enable the agent.';
        }
      })
      .catch(() => {
        if (panelClosed || authChipRequest !== request) return;
        authChip.className = 'sp-cu-auth-chip unauthed';
        authLabel.textContent = 'Auth unavailable';
      });
  }
  refreshAuthChip();

  controls.appendChild(runAutofillBtn);
  controls.appendChild(continueBtn);
  controls.appendChild(takeOverBtn);
  controls.appendChild(stopBtn);
  controls.appendChild(authChip);
  controls.appendChild(controlsLabel);
  controls.appendChild(askLabel);
  controls.appendChild(clearBtn);
  panelEl.appendChild(controls);

  const setupCard = document.createElement('div');
  setupCard.className = 'sp-cu-setup';
  setupCard.hidden = true;
  const setupTitle = document.createElement('div');
  setupTitle.className = 'sp-cu-setup-title';
  const setupHeadline = document.createElement('div');
  setupHeadline.className = 'sp-cu-setup-headline';
  setupHeadline.textContent = BROWSER_CONTROL_CONSENT_HEADLINE;
  const setupBody = document.createElement('p');
  setupBody.className = 'sp-cu-setup-body';
  setupBody.textContent = BROWSER_CONTROL_CONSENT_BODY;
  const setupBtn = document.createElement('button');
  setupBtn.type = 'button';
  setupBtn.className = 'sp-cu-run-btn';
  setupCard.append(setupTitle, setupHeadline, setupBody, setupBtn);
  panelEl.appendChild(setupCard);

  const taskForm = document.createElement('form');
  taskForm.className = 'sp-cu-task';
  taskForm.noValidate = true;
  const taskLabel = document.createElement('label');
  taskLabel.className = 'sp-cu-task-label';
  taskLabel.htmlFor = 'sp-cu-goal';
  taskLabel.textContent = 'Task';
  const goalInput = document.createElement('textarea');
  goalInput.id = 'sp-cu-goal';
  goalInput.rows = 2;
  goalInput.maxLength = 4096;
  goalInput.placeholder =
    'Tell AGI what to do on this page, for example: find the cheapest direct flight to Denver next Friday';
  const taskRow = document.createElement('div');
  taskRow.className = 'sp-cu-task-row';
  const taskSiteEl = document.createElement('span');
  taskSiteEl.className = 'sp-cu-task-site';
  taskSiteEl.setAttribute('role', 'status');
  const startBtn = document.createElement('button');
  startBtn.type = 'submit';
  startBtn.className = 'sp-cu-run-btn';
  startBtn.textContent = 'Start';
  taskRow.append(taskSiteEl, startBtn);
  taskForm.append(taskLabel, goalInput, taskRow);
  panelEl.appendChild(taskForm);

  let taskSite: ComputerUseTaskSite = { kind: 'none' };
  let taskRunning = false;
  let startTaskHandler: ((goal: string) => void) | null = null;
  let approveSiteHandler: ((origin: string) => void) | null = null;

  function siteHost(origin: string): string {
    try {
      return new URL(origin).host;
    } catch {
      return origin;
    }
  }

  function renderTaskSite(): void {
    setupCard.hidden = taskSite.kind !== 'needs-approval';
    if (taskSite.kind === 'needs-approval') {
      const host = siteHost(taskSite.origin);
      setupTitle.textContent = `Let AGI act on ${host}`;
      setupBtn.textContent = `Allow browser control on ${host}`;
    }
    taskSiteEl.textContent =
      taskSite.kind === 'ready'
        ? `Works on ${siteHost(taskSite.origin)}`
        : taskSite.kind === 'needs-approval'
          ? `Allow ${siteHost(taskSite.origin)} above to start`
          : taskSite.kind === 'restricted'
            ? 'AGI cannot act on this page. Open an ordinary website.'
            : '';
    startBtn.disabled = taskRunning || taskSite.kind !== 'ready';
    goalInput.disabled = taskRunning;
  }

  function submitTask(): void {
    const goal = goalInput.value.trim();
    if (!goal || taskRunning || taskSite.kind !== 'ready') {
      goalInput.focus();
      return;
    }
    startTaskHandler?.(goal);
  }

  taskForm.addEventListener('submit', (event) => {
    event.preventDefault();
    submitTask();
  });
  goalInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || isImeComposingKey(event)) return;
    event.preventDefault();
    submitTask();
  });
  setupBtn.addEventListener('click', () => {
    if (taskSite.kind === 'needs-approval') approveSiteHandler?.(taskSite.origin);
  });
  renderTaskSite();

  const usageMeter = document.createElement('div');
  usageMeter.className = 'sp-cu-usage-meter';
  usageMeter.setAttribute('aria-label', 'Agent usage');

  const usageStepsEl = document.createElement('span');
  usageStepsEl.className = 'sp-cu-usage-steps';
  usageStepsEl.textContent = `Steps: 0/${DEFAULT_MAX_AGENT_STEPS}`;

  const barTrack = document.createElement('div');
  barTrack.className = 'sp-cu-usage-bar-track';
  const barFill = document.createElement('div');
  barFill.className = 'sp-cu-usage-bar-fill';
  barTrack.appendChild(barFill);

  const usageTokensEl = document.createElement('span');
  usageTokensEl.className = 'sp-cu-usage-tokens';
  usageTokensEl.textContent = '';

  usageMeter.appendChild(usageStepsEl);
  usageMeter.appendChild(barTrack);
  usageMeter.appendChild(usageTokensEl);
  panelEl.appendChild(usageMeter);

  const logEl = document.createElement('div');
  logEl.id = 'sp-cu-log';

  const emptyEl = document.createElement('div');
  emptyEl.className = 'sp-cu-empty';
  emptyEl.textContent =
    'No agent activity yet.\n\nGive AGI a task above and it works in this tab, asking before ' +
    'sensitive steps. On a Greenhouse, Lever or Ashby job page, Run Autofill fills the application.';
  logEl.appendChild(emptyEl);

  const stepsToggle = document.createElement('button');
  stepsToggle.type = 'button';
  stepsToggle.className = 'sp-cu-steps-toggle';
  stepsToggle.setAttribute('aria-controls', logEl.id);
  const stepsChevron = document.createElement('span');
  stepsChevron.className = 'sp-cu-steps-chevron';
  stepsChevron.setAttribute('aria-hidden', 'true');
  stepsChevron.textContent = '›';
  const stepsLabel = document.createElement('span');
  stepsLabel.textContent = 'Assistant steps';
  stepsToggle.append(stepsChevron, stepsLabel);

  function setStepsOpen(open: boolean): void {
    stepsToggle.setAttribute('aria-expanded', String(open));
    logEl.hidden = !open;
  }
  setStepsOpen(true);
  stepsToggle.addEventListener('click', () => {
    setStepsOpen(logEl.hidden);
  });

  const guidanceForm = document.createElement('form');
  guidanceForm.className = 'sp-cu-guidance';
  guidanceForm.noValidate = true;
  guidanceForm.hidden = true;
  const guidanceNotice = document.createElement('p');
  guidanceNotice.className = 'sp-cu-guidance-notice';
  guidanceNotice.setAttribute('role', 'status');
  guidanceNotice.hidden = true;
  const guidanceRow = document.createElement('div');
  guidanceRow.className = 'sp-cu-guidance-row';
  const guidanceInput = document.createElement('textarea');
  guidanceInput.id = 'sp-cu-guidance-input';
  guidanceInput.rows = 1;
  guidanceInput.maxLength = MAX_RUN_GUIDANCE_CHARS;
  guidanceInput.placeholder = 'Add details to this task…';
  guidanceInput.setAttribute('aria-label', 'Add details to this task');
  const guidanceBtn = document.createElement('button');
  guidanceBtn.type = 'submit';
  guidanceBtn.className = 'sp-cu-run-btn';
  guidanceBtn.textContent = 'Add';
  guidanceBtn.disabled = true;
  guidanceRow.append(guidanceInput, guidanceBtn);
  guidanceForm.append(guidanceNotice, guidanceRow);

  function renderGuidance(): void {
    guidanceForm.hidden = activeRunId === null && guidanceNotice.hidden;
    guidanceBtn.disabled = activeRunId === null || guidanceInput.value.trim().length === 0;
  }

  function showGuidanceNotice(text: string): void {
    guidanceNotice.textContent = text;
    guidanceNotice.hidden = false;
    renderGuidance();
  }

  function hideGuidanceNotice(): void {
    guidanceNotice.hidden = true;
    guidanceNotice.textContent = '';
    renderGuidance();
  }

  function restoreUnusedGuidance(text: string, notice: string): void {
    const draft = guidanceInput.value.trim();
    guidanceInput.value = draft ? `${text}\n${draft}` : text;
    showGuidanceNotice(notice);
  }

  async function submitGuidance(): Promise<void> {
    const runId = activeRunId;
    const text = guidanceInput.value.trim();
    if (!runId || !text) return;
    guidanceInput.value = '';
    hideGuidanceNotice();
    const message: ComputerUseGuidanceMessage = {
      type: 'ADD_COMPUTER_USE_GUIDANCE',
      runId,
      text,
    };
    let response: ComputerUseCommandResponse | null = null;
    try {
      response = (await chrome.runtime.sendMessage(message)) as ComputerUseCommandResponse;
    } catch {
      response = null;
    }
    if (panelClosed) return;
    if (response?.success === true && response.applied === true) {
      noteRunActivity();
      return;
    }
    restoreUnusedGuidance(
      text,
      response?.applied === false
        ? GUIDANCE_NOT_APPLIED_MESSAGE
        : (response?.error ?? GUIDANCE_REFUSED_MESSAGE),
    );
  }

  guidanceForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void submitGuidance();
  });
  guidanceInput.addEventListener('input', () => {
    if (!guidanceInput.value.trim() && activeRunId === null) hideGuidanceNotice();
    else renderGuidance();
  });
  guidanceInput.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.shiftKey || isImeComposingKey(event)) return;
    event.preventDefault();
    void submitGuidance();
  });

  panelEl.append(stepsToggle, logEl, guidanceForm);

  function fmtTime(): string {
    const d = new Date();
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
  }

  function setEmpty(isEmpty: boolean): void {
    emptyEl.style.display = isEmpty ? '' : 'none';
  }

  function buildStepEl(step: AgentLoopStep): DocumentFragment {
    const frag = document.createDocumentFragment();
    const screenshotUrl =
      step.kind === 'screenshot' &&
      step.screenshotDataUrl &&
      /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(step.screenshotDataUrl)
        ? step.screenshotDataUrl
        : undefined;

    const stepEl = document.createElement('div');
    stepEl.className = `sp-cu-step kind-${step.kind}`;

    const iconEl = document.createElement('div');
    iconEl.className = 'sp-cu-step-icon';

    const bodyEl = document.createElement('div');
    bodyEl.className = 'sp-cu-step-body';

    const titleEl = document.createElement('div');
    titleEl.className = 'sp-cu-step-title';

    const detailEl = document.createElement('div');
    detailEl.className = 'sp-cu-step-detail';

    const timeEl = document.createElement('div');
    timeEl.className = 'sp-cu-step-time';
    timeEl.textContent = fmtTime();

    const makeExpandable = (): void => {
      detailEl.title = 'Click to expand';
      detailEl.style.cursor = 'pointer';
      detailEl.setAttribute('role', 'button');
      detailEl.setAttribute('tabindex', '0');
      detailEl.setAttribute('aria-expanded', 'false');
      const toggle = (): void => {
        const nowExpanded = detailEl.classList.toggle('expanded');
        detailEl.setAttribute('aria-expanded', String(nowExpanded));
        detailEl.title = nowExpanded ? 'Click to collapse' : 'Click to expand';
      };
      detailEl.addEventListener('click', toggle);
      detailEl.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          toggle();
        }
      });
    };

    switch (step.kind) {
      case 'tool_call': {
        const emoji = (step.toolName && TOOL_EMOJI[step.toolName]) ?? KIND_EMOJI['tool_call'] ?? '';
        iconEl.textContent = emoji;
        titleEl.textContent = formatToolCallTitle(step.toolName ?? '', step.toolArgs);
        if (step.toolName !== 'type' && step.toolArgs && Object.keys(step.toolArgs).length > 0) {
          detailEl.textContent = formatArgs(step.toolArgs);
          makeExpandable();
        }
        break;
      }
      case 'tool_result': {
        const outcome = step.actionOutcome;
        const verified =
          outcome?.status === 'succeeded' &&
          outcome.verified &&
          outcome.verification?.passed === true;
        const refused = outcome?.status === 'refused';
        const failed = outcome?.status === 'failed';
        stepEl.dataset['outcome'] = verified
          ? 'succeeded'
          : refused
            ? 'refused'
            : failed
              ? 'failed'
              : 'unverified';
        iconEl.textContent = verified
          ? '\u{2713}'
          : refused
            ? '\u{25CB}'
            : failed
              ? '\u{26A0}'
              : '\u{2022}';
        titleEl.textContent = `${verified ? 'Completed' : refused ? 'Skipped' : failed ? 'Not verified' : 'Result'}: ${step.toolName ?? 'action'}`;
        if (step.toolResult) {
          detailEl.textContent = step.toolResult.slice(0, 300);
          makeExpandable();
        }
        break;
      }
      case 'error': {
        iconEl.textContent = KIND_EMOJI['error'] ?? '';
        titleEl.textContent = `Error: ${step.toolName ?? 'tool'}`;
        detailEl.textContent = step.errorMessage ?? '';
        if (detailEl.textContent) makeExpandable();
        stepEl.style.background = 'color-mix(in srgb, var(--agi-ext-danger) 5%, transparent)';
        break;
      }
      case 'final': {
        iconEl.textContent = KIND_EMOJI['final'] ?? '';
        titleEl.textContent = 'Agent finished';
        if (step.finalMessage) {
          detailEl.textContent = step.finalMessage.slice(0, 400);
          detailEl.classList.add('expanded');
        }
        stepEl.style.background = 'color-mix(in srgb, var(--agi-ext-success) 5%, transparent)';
        break;
      }
      case 'injection_blocked': {
        iconEl.textContent = KIND_EMOJI['error'] ?? '';
        titleEl.textContent = t('spBrowserStepInjectionBlocked');
        detailEl.textContent = step.errorMessage ?? '';
        if (detailEl.textContent) makeExpandable();
        stepEl.style.background = 'color-mix(in srgb, var(--agi-ext-danger) 5%, transparent)';
        break;
      }
      case 'user_guidance': {
        iconEl.textContent = KIND_EMOJI['user_guidance'] ?? '';
        titleEl.textContent = 'You added details';
        detailEl.textContent = step.guidance ?? '';
        if (detailEl.textContent) detailEl.classList.add('expanded');
        break;
      }
      case 'screenshot': {
        iconEl.textContent = TOOL_EMOJI['screenshot'] ?? '';
        titleEl.textContent = screenshotUrl ? 'Screenshot captured' : 'Screenshot unavailable';
        break;
      }
    }

    bodyEl.appendChild(titleEl);
    if (detailEl.textContent) bodyEl.appendChild(detailEl);
    stepEl.appendChild(iconEl);
    stepEl.appendChild(bodyEl);
    stepEl.appendChild(timeEl);
    frag.appendChild(stepEl);

    if (screenshotUrl) {
      const img = document.createElement('img');
      img.src = screenshotUrl;
      img.alt = 'Agent screenshot';
      img.loading = 'lazy';
      frag.appendChild(buildImageViewerButton(img, 'sp-cu-screenshot'));
    }

    return frag;
  }

  function formatToolCallTitle(toolName: string, args?: Record<string, unknown>): string {
    switch (toolName) {
      case 'resize_window':
        return `Resize browser window: ${String(args?.['width'] ?? '')} × ${String(args?.['height'] ?? '')}`;
      case 'list_tabs':
        return 'Read task tabs';
      case 'open_tab':
        return `Open task tab: ${String(args?.['url'] ?? '').slice(0, 60)}`;
      case 'switch_tab':
        return `Switch to task tab ${String(args?.['tabId'] ?? '')}`;
      case 'close_tab':
        return `Close task-created tab ${String(args?.['tabId'] ?? '')}`;
      case 'go_back':
        return 'Go back in the task tab';
      case 'go_forward':
        return 'Go forward in the task tab';
      case 'reload':
        return 'Reload the task tab';
      case 'click':
        if (args?.['selector']) return `Click: ${String(args['selector']).slice(0, 60)}`;
        if (args?.['x'] !== undefined)
          return `Click at (${String(args['x'])}, ${String(args['y'])})`;
        return 'Click';
      case 'type':
        return t('spBrowserStepTyping');
      case 'select_option':
        return `Choose option: ${String(args?.['option'] ?? '').slice(0, 60)}`;
      case 'navigate':
        return `Navigate to: ${String(args?.['url'] ?? '').slice(0, 60)}`;
      case 'scroll':
        if (args?.['toSelector']) return `Scroll to: ${String(args['toSelector']).slice(0, 50)}`;
        return `Scroll ${String(args?.['dy'] ?? '?')}px`;
      case 'read_dom':
        return 'Read page DOM';
      case 'find':
        return `Find: "${String(args?.['description'] ?? '').slice(0, 50)}"`;
      case 'download_file':
        return `Download: ${String(args?.['url'] ?? '').slice(0, 60)}`;
      case 'read_console':
        return 'Read page console';
      case 'read_network':
        return 'Read page network';
      default:
        return toolName || 'Tool call';
    }
  }

  function formatArgs(args: Record<string, unknown>): string {
    return Object.entries(args)
      .map(([k, v]) => `${k}: ${String(v).slice(0, 120)}`)
      .join('\n');
  }

  function appendStep(step: AgentLoopStep): void {
    setEmpty(false);
    const frag = buildStepEl(step);
    logEl.appendChild(frag);
    logEl.scrollTop = logEl.scrollHeight;
  }

  function showHandoffBanner(reason: string, kind: PanelNoticeKind = 'escalation'): void {
    const presentation = BANNER_PRESENTATION[kind];
    bannerTitle.textContent = presentation.title;
    bannerIcon.textContent = presentation.icon;
    banner.setAttribute('data-kind', presentation.style);
    bannerSub.textContent = reason;
    banner.classList.add('visible');
  }

  function hideHandoffBanner(): void {
    banner.classList.remove('visible');
  }

  function clearLog(): void {
    dismissPendingApprovals();
    logEl.replaceChildren(emptyEl);
    setEmpty(true);
    hideHandoffBanner();
  }

  function isAskBeforeActing(): boolean {
    return modeSelect.value === 'ask';
  }

  function showApprovalCard(
    toolName: string,
    description: string,
    canAllowForTask: boolean,
    resolve: (
      decision: ComputerUseApprovalDecision,
      upload?: BrowserUploadedFileMetadata[],
      denied?: boolean,
    ) => void,
    upload?: { binding: BrowserUploadBinding; assertCurrent: () => void | Promise<void> },
    wording?: { title?: string; allowLabel?: string },
  ): void {
    if (toolName === 'upload_file' && !upload) {
      showHandoffBanner(
        'The file upload request could not be verified, so it was skipped.',
        'error',
      );
      resolve('skip');
      return;
    }
    const card = buildBrowserApprovalCard({
      toolName,
      ...(wording?.title ? { title: wording.title } : {}),
      ...(wording?.allowLabel ? { allowLabel: wording.allowLabel } : {}),
      description,
      canAllowForTask,
      ...(upload ? { upload } : {}),
      isCurrent: (binding) =>
        activeRunId === binding.runId && activeRunGeneration === binding.runGeneration,
      onSettled: (restoreFocus) => {
        pendingApprovals.delete(card.dismiss);
        if (restoreFocus) stopBtn.focus();
      },
      resolve,
    });
    pendingApprovals.add(card.dismiss);
    setStepsOpen(true);
    logEl.insertBefore(card.element, logEl.firstChild);
    logEl.scrollTop = 0;
    card.focus();
  }

  function onRunAutofill(handler: () => void): void {
    _runAutofillHandler = handler;
  }

  function onStartTask(handler: (goal: string) => void): void {
    startTaskHandler = handler;
  }

  function onApproveSite(handler: (origin: string) => void): void {
    approveSiteHandler = handler;
  }

  function setTaskSite(site: ComputerUseTaskSite): void {
    taskSite = site;
    renderTaskSite();
  }

  function focusTask(): void {
    goalInput.focus();
  }

  function updateUsageMeter(usage: AgentLoopUsage): void {
    const { stepsUsed, maxSteps, totalTokens } = usage;
    usageStepsEl.textContent = `Steps: ${stepsUsed}/${maxSteps}`;
    const pct = Math.min(100, (stepsUsed / Math.max(maxSteps, 1)) * 100);
    barFill.style.width = `${pct}%`;
    if (totalTokens > 0) {
      const kTokens =
        totalTokens >= 1000 ? `${(totalTokens / 1000).toFixed(1)}k` : String(totalTokens);
      usageTokensEl.textContent = `~${kTokens} tokens`;
    } else {
      usageTokensEl.textContent = '';
    }
  }

  return {
    panelEl,
    appendStep,
    showHandoffBanner,
    hideHandoffBanner,
    clearLog,
    isAskBeforeActing,
    showApprovalCard,
    dismissApprovals: dismissPendingApprovals,
    onRunAutofill,
    onStartTask,
    onApproveSite,
    setTaskSite,
    focusTask,
    updateUsageMeter,
    refreshAuthChip,
    setRunState,
    setPaused,
    ownsRun,
    acceptsRunWindow,
    noteRunActivity,
    confirmRunState: () => void reconcileRunState(),
  };
}
