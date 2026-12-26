import { agiWebUrl } from './lib/webOrigin';
import { t } from './i18n';
import { createLogoutControl, logoutHint } from './features/options/logout-control';
import {
  browserShortcutsDependencies,
  createShortcutsSection,
  type ShortcutsSection,
} from './features/options/shortcuts-section';
import {
  createAccountLinksSection,
  createDesktopSection,
  createKeyboardSection,
  createOptionsSection,
  optionsDestinations,
} from './features/options/destinations';
import {
  SCHEDULES_SECTION_CSS,
  buildSchedulesSection,
  takeScheduleDraft,
} from './features/side-panel/schedulesSection';
import {
  CircleHelp,
  Palette,
  ShieldCheck,
  SlidersHorizontal,
  UserRound,
  Zap,
  renderIcon,
  Globe,
  MousePointerClick,
  History,
  ShieldBan,
  Bell,
  Mic,
  Volume2,
  Languages,
  PanelsTopLeft,
} from './assets/icons';
import { getExtensionTokensCssAuto } from './tokens';
import {
  FREE_TRIAL_GATEWAY,
  getAuthToken,
  signOutOfAccount,
} from './features/cloud-bridge/freeTrialClient';
import { createApprovalHistorySection } from './features/options/approval-history-section';
import { platformRequestHeaders } from './platformHeaders';
import {
  isClerkExtensionAuthConfigured,
  openClerkSignIn,
  watchSyncHostSession,
} from './features/cloud-bridge/clerkAuth';
import { beginOptionsAccountRefresh } from './features/options/account-state';
import {
  normalizeApprovedSiteOrigin,
  sanitizeApprovedSiteOrigins,
  selectApprovedSiteOrigin,
} from './features/options/site-allowlist';
import {
  AUTO_MODE_DISCLOSURE,
  createSitePermissionPolicySection,
} from './features/options/site-permission-policy';
import { createAllSitesRow } from './features/options/all-sites-row';
import { createHistoryAccessRow } from './features/options/history-access-row';
import { saveApprovedSites } from './features/options/allowlist-save';
import { createBlockedSitesSection } from './features/options/blocked-sites-section';
import { blockedHostOf, urlBlockedBy } from './features/site-policy/blockMatch';
import {
  readUserSiteBlocklist,
  USER_SITE_BLOCKLIST_STORAGE_KEY,
} from './features/site-policy/userBlocklist';
import { createDataHandlingSection } from './features/options/data-handling-section';
import { createAppearanceSection } from './features/options/appearance-section';
import { exportExtensionDiagnostics } from './features/diagnostics';
import { createReportSection } from './features/feedback/report-form';
import { SITE_ALLOWLIST_STORAGE_KEY } from './background/policy';
import { loadSitePolicyInput } from './features/site-policy/store';
import {
  PRODUCT_ANALYTICS_CHOICES_PATH,
  evaluateSitePolicy,
  sitePolicyDenialMessage,
} from '@agiworkforce/types';
import {
  BROWSER_CONTROL_CONSENT_BODY,
  BROWSER_CONTROL_CONSENT_HEADLINE,
  grantBrowserControlConsent,
  readBrowserControlConsent,
  removeBrowserControlHostPermission,
  requestBrowserControlHostPermission,
  revokeBrowserControlConsent,
} from './features/computer-use/browserControlConsent';
import {
  ACCOUNT_ORIGIN_REFUSAL,
  isExtensionAccountOrigin,
} from './features/computer-use/accountOrigins';
import {
  autofillProfileHidden,
  clearAutofillProfile,
  loadAutofillProfile,
  saveAutofillProfile,
} from './features/content/autofill/profile-storage';
import { guardStartup } from './features/surface/errorScreen';

/** True once this script has run to its end; an error before that shows the branded error screen. */
let optionsScriptLoaded = false;
guardStartup(() => optionsScriptLoaded);
document.documentElement.setAttribute('data-agi-startup-guarded', '');

const DEV_BEARER_KEY = 'agi_dev_bearer_token';

function injectStyles(): void {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    ${getExtensionTokensCssAuto()}

    body {
      font-family: 'Mona Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
      font-size: 15px;
      line-height: 1.5;
      -webkit-font-smoothing: antialiased;
      color: var(--agi-ext-text);
      background: var(--agi-ext-bg);
      min-height: 100vh;
    }

    .opt-page {
      max-width: 736px;
      margin: 0 auto;
      padding: clamp(32px, 6vw, 72px) 20px 72px;
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .opt-header {
      display: flex;
      align-items: center;
      gap: 14px;
      padding-bottom: 20px;
    }

    .opt-header-title {
      font-size: clamp(26px, 5vw, 34px);
      font-weight: 600;
      letter-spacing: -0.034em;
      line-height: 1.15;
      color: var(--agi-ext-text);
    }

    .opt-header-sub {
      font-size: 15px;
      color: var(--agi-ext-text-muted);
      margin-top: 4px;
    }

    .opt-section {
      background: var(--agi-ext-surface);
      border: 1px solid var(--agi-ext-border);
      border-radius: 16px;
      box-shadow: var(--agi-ext-elevation-1);
      overflow: hidden;
    }

    .opt-section[hidden] { display: none; }

    .opt-access-details {
      padding: 14px 0;
      border-bottom: 1px solid var(--agi-ext-border);
    }
    .opt-access-details summary {
      cursor: pointer;
      color: var(--agi-ext-text-muted);
    }
    .opt-access-details summary:focus-visible {
      outline: 2px solid var(--agi-ext-focus);
      outline-offset: 2px;
    }
    .opt-access-details .opt-row-hint { margin-top: 10px; }

    .opt-section-header {
      padding: 20px 20px 6px;
    }

    .opt-section-title {
      font-size: 17px;
      font-weight: 600;
      letter-spacing: -0.018em;
      color: var(--agi-ext-text);
    }

    .opt-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 20px;
      border-bottom: 1px solid var(--agi-ext-border);
    }

    .opt-row:last-child { border-bottom: none; }

    .opt-row-label {
      font-size: 15px;
      font-weight: 520;
      color: var(--agi-ext-text);
    }

    .opt-row-hint {
      font-size: 14px;
      color: var(--agi-ext-text-muted);
      margin-top: 2px;
      line-height: 1.4;
    }

    .opt-link {
      font-size: 14px;
      font-weight: 500;
      color: var(--agi-ext-accent-text);
      text-decoration: none;
      flex-shrink: 0;
      white-space: nowrap;
    }

    .opt-link:hover { text-decoration: underline; }
    .opt-link:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }

    .opt-toggle {
      appearance: none;
      width: 36px;
      height: 20px;
      border-radius: 10px;
      background: var(--agi-ext-hover);
      position: relative;
      cursor: pointer;
      transition: background 0.2s;
      flex-shrink: 0;
      border: none;
      outline: none;
    }

    .opt-toggle:checked { background: var(--agi-ext-accent); }

    .opt-toggle::after {
      content: '';
      position: absolute;
      width: 14px;
      height: 14px;
      border-radius: 50%;
      background: var(--agi-ext-toggle-knob);
      /* Definition ring. The OFF track is --agi-ext-hover, which is #f0f0f0 in
         the light theme, a plain white knob on it was ~1.05:1 and the OFF
         state read as an empty pill. An outset ring costs no layout and
         reads on both grounds. */
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.28), 0 1px 2px rgba(0, 0, 0, 0.28);
      top: 3px;
      left: 3px;
      transition: transform 0.2s;
    }

    .opt-toggle:checked::after { transform: translateX(16px); }
    .opt-toggle:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }

    .opt-policy-select {
      flex-shrink: 0;
      max-width: 340px;
      background: var(--agi-ext-raised);
      border: 1px solid var(--agi-ext-border);
      border-radius: 10px;
      padding: 8px 12px;
      font-size: 14px;
      color: var(--agi-ext-text);
      font-family: inherit;
      outline: none;
    }

    .opt-policy-select:disabled { color: var(--agi-ext-text-muted); background: var(--agi-ext-hover); cursor: not-allowed; }

    /* Respect the OS "reduce motion" setting. Five infinite animations (typing
       dots, spinners, pulse states) plus smooth scrolling ran unconditionally,
       which is a vestibular-trigger risk and an accessibility failure. Motion is
       reduced to near-zero rather than removed, so state changes still register. */
    @media (prefers-reduced-motion: reduce) {
      *, *::before, *::after {
        animation-duration: 0.01ms !important;
        animation-iteration-count: 1 !important;
        transition-duration: 0.01ms !important;
        scroll-behavior: auto !important;
      }
    }
    @media (forced-colors: active) {
      .opt-toggle { border: 1px solid CanvasText; }
      .opt-toggle::after { background: CanvasText; box-shadow: none; }
      .opt-toggle:checked { background: Highlight; }
      .opt-toggle:checked::after { background: HighlightText; }
    }
    /* Allowlist */
    .opt-allowlist-body {
      padding: 10px 20px 20px;
    }

    .opt-allowlist-help {
      font-size: 14px;
      color: var(--agi-ext-text-muted);
      margin-bottom: 10px;
      line-height: 1.45;
    }

    .opt-allowlist-current-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 10px;
    }

    .opt-allowlist-origin {
      flex: 1;
      font-size: 14px;
      color: var(--agi-ext-text-muted);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .opt-allowlist-toggle-btn {
      background: var(--agi-ext-primary);
      color: var(--agi-ext-on-primary);
      border: none;
      border-radius: 10px;
      padding: 7px 16px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      flex-shrink: 0;
      transition: background 0.12s;
    }

    .opt-allowlist-toggle-btn:hover:not(:disabled) {
      background: var(--agi-ext-primary-hover);
    }

    .opt-allowlist-toggle-btn:disabled {
      background: var(--agi-ext-hover);
      color: var(--agi-ext-text-muted);
      cursor: not-allowed;
    }

    .opt-allowlist-toggle-btn.remove {
      background: none;
      border: 1px solid var(--agi-ext-border);
      color: var(--agi-ext-danger-text);
    }

    .opt-allowlist-toggle-btn.remove:hover {
      background: color-mix(in srgb, var(--agi-ext-danger) 10%, transparent);
    }

    .opt-allowlist-consent {
      border: 1px solid var(--agi-ext-border);
      border-radius: 8px;
      padding: 10px 12px;
      margin-bottom: 10px;
    }

    .opt-allowlist-consent-headline {
      font-size: 14px;
      font-weight: 600;
      color: var(--agi-ext-danger-text);
      margin-bottom: 4px;
    }

    .opt-allowlist-consent-actions {
      display: flex;
      gap: 8px;
      margin-top: 10px;
    }

    .opt-allowlist-list {
      list-style: none;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .opt-allowlist-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 12px;
      background: var(--agi-ext-bg);
      border: 1px solid var(--agi-ext-border);
      border-radius: 10px;
    }

    .opt-allowlist-item-origin {
      flex: 1;
      font-size: 14px;
      color: var(--agi-ext-text);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .opt-allowlist-item-remove {
      background: none;
      border: none;
      color: var(--agi-ext-text-muted);
      font-size: 16px;
      line-height: 1;
      cursor: pointer;
      padding: 0 2px;
      transition: color 0.12s;
      flex-shrink: 0;
    }

    .opt-allowlist-item-remove:hover { color: var(--agi-ext-danger-text); }

    .opt-allowlist-empty {
      font-size: 14px;
      color: var(--agi-ext-text-muted);
      padding: 4px 0;
    }

    /* Danger button */
    .opt-btn-danger {
      background: none;
      border: 1px solid var(--agi-ext-border);
      color: var(--agi-ext-danger-text);
      border-radius: 10px;
      padding: 7px 16px;
      font-size: 14px;
      cursor: pointer;
      transition: background 0.12s;
    }

    .opt-btn-danger:hover {
      background: color-mix(in srgb, var(--agi-ext-danger) 10%, transparent);
    }

    .opt-btn-secondary {
      background: var(--agi-ext-raised);
      border: 1px solid var(--agi-ext-border);
      color: var(--agi-ext-text);
      border-radius: 10px;
      padding: 7px 16px;
      font-size: 14px;
      cursor: pointer;
      transition: background 0.12s;
    }

    .opt-btn-secondary:hover { background: var(--agi-ext-hover); }
    .opt-btn-secondary:disabled { opacity: 0.55; cursor: default; }

    .opt-approval-history {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 16px;
      border-top: 1px solid var(--agi-ext-border);
    }

    .opt-approval-history-list {
      margin: 0;
      padding: 0;
      list-style: none;
    }

    .opt-approval-history-item {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 4px 12px;
      padding: 10px 0;
    }

    .opt-approval-history-item + .opt-approval-history-item { border-top: 1px solid var(--agi-ext-border); }
    .opt-approval-history-item .opt-row-hint { margin-top: 0; }

    .opt-approval-history-summary {
      display: flex;
      flex: 1;
      min-width: 0;
      gap: 6px;
      font-size: 14px;
      color: var(--agi-ext-text);
    }

    .opt-approval-history-decision { font-weight: 560; }
    .opt-approval-history-tool { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

    .opt-approval-history-open {
      min-height: 24px;
      padding: 0;
      border: none;
      background: none;
      color: var(--agi-ext-accent-text);
      font-size: 14px;
      text-decoration: underline;
      cursor: pointer;
    }

    .opt-approval-history-pager { display: flex; justify-content: flex-end; gap: 8px; }

    .opt-btn-secondary:focus-visible,
    .opt-approval-history-open:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }

    /* Shortcuts table */
    .opt-shortcuts-table {
      width: 100%;
      border-collapse: collapse;
    }

    .opt-shortcuts-table td,
    .opt-shortcuts-table th {
      padding: 10px 16px;
      font-size: 14px;
      border-bottom: 1px solid var(--agi-ext-border);
      text-align: left;
    }

    .opt-shortcuts-table tr:last-child td,
    .opt-shortcuts-table tr:last-child th { border-bottom: none; }

    .opt-shortcuts-table th {
      color: var(--agi-ext-text-muted);
      font-weight: 400;
    }

    .opt-shortcuts-table + .opt-save-status {
      display: block;
      padding: 10px 16px 14px;
      border-top: 1px solid var(--agi-ext-border);
    }

    .opt-shortcut-kbd {
      display: inline-flex;
      gap: 2px;
    }

    kbd {
      background: var(--agi-ext-bg);
      border: 1px solid var(--agi-ext-border);
      border-radius: 4px;
      padding: 2px 6px;
      font-family: 'Mona Sans Mono', ui-monospace, monospace;
      font-size: 14px;
      color: var(--agi-ext-text);
    }

    .opt-row-side {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
    }

    .opt-read-aloud {
      flex-wrap: wrap;
    }

    .opt-read-aloud-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }

    .opt-shortcut-form {
      border-bottom: 1px solid var(--agi-ext-border);
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 16px 0;
    }

    .opt-shortcut-form[hidden],
    .opt-confirm[hidden] {
      display: none;
    }

    .opt-shortcut-form .opt-profile-actions {
      border-top: 0;
      padding-inline: 0;
    }

    .opt-shortcut-row {
      flex-wrap: wrap;
    }

    .opt-confirm {
      flex: 1 1 100%;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .opt-confirm .opt-profile-actions {
      border-top: 0;
      padding: 0;
    }

    .opt-record-capture {
      justify-content: flex-start;
      cursor: pointer;
    }

    .opt-pairing-code {
      background: var(--agi-ext-bg);
      border: 1px solid var(--agi-ext-border);
      border-radius: 10px;
      color: var(--agi-ext-text);
      font-family: 'Mona Sans Mono', ui-monospace, monospace;
      font-size: 14px;
      min-height: 28px;
      padding: 4px 10px;
      width: 120px;
    }

    .opt-shortcut-schedules {
      border-top: 1px solid var(--agi-ext-border);
      padding: 12px 16px;
    }

    .sp-visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: -1px;
      padding: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }

    ${SCHEDULES_SECTION_CSS}

    .opt-version {
      font-size: 14px;
      color: var(--agi-ext-text-muted);
      text-align: center;
    }

    /* Profile editor */
    .opt-profile-grid {
      padding: 14px 16px;
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 10px 16px;
    }

    .opt-field {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }

    .opt-field.full-width {
      grid-column: 1 / -1;
    }

    .opt-field label {
      font-size: 14px;
      font-weight: 500;
      color: var(--agi-ext-text-muted);
    }

    .opt-field input,
    .opt-field textarea,
    .opt-field select {
      background: var(--agi-ext-bg);
      border: 1px solid var(--agi-ext-border);
      border-radius: 10px;
      padding: 8px 12px;
      font-size: 14px;
      color: var(--agi-ext-text);
      font-family: inherit;
      outline: none;
      transition: border-color 0.15s;
    }

    /* Inputs have no width, so each 1fr grid track could not shrink below the
       browser's default input width and the page scrolled horizontally, clipping
       the right-hand column. There was no @media rule in this file at all. */
    .opt-field input,
    .opt-field textarea,
    .opt-field select {
      width: 100%;
      min-width: 0;
      box-sizing: border-box;
    }

    @media (max-width: 520px) {
      .opt-profile-grid {
        grid-template-columns: 1fr;
      }
      .opt-page {
        padding: 20px 14px 32px;
      }
    }

    .opt-field textarea {
      resize: vertical;
      min-height: 72px;
    }

    .opt-profile-actions {
      padding: 10px 16px 14px;
      display: flex;
      align-items: center;
      gap: 10px;
      border-top: 1px solid var(--agi-ext-border);
    }

    .opt-btn-primary {
      background: var(--agi-ext-primary);
      color: var(--agi-ext-on-primary);
      border: none;
      border-radius: 10px;
      padding: 6px 16px;
      font-size: 14px;
      font-weight: 500;
      cursor: pointer;
      transition: background 0.12s;
    }

    .opt-btn-primary:hover:not(:disabled) {
      background: var(--agi-ext-primary-hover);
    }

    .opt-btn-primary:disabled,
    .opt-btn-danger:disabled,
    .opt-allowlist-item-remove:disabled {
      background: var(--agi-ext-hover);
      color: var(--agi-ext-text-muted);
      cursor: wait;
    }

    .opt-save-status {
      font-size: 14px;
      color: var(--agi-ext-text-muted);
    }

    .opt-save-status.saved {
      color: var(--agi-ext-success-text);
    }

    .opt-save-status.error {
      color: var(--agi-ext-danger-text);
    }

    .opt-sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    /* Dev bearer token section */
    .opt-bearer-body {
      padding: 12px 16px 14px;
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .opt-bearer-help {
      font-size: 14px;
      color: var(--agi-ext-text-muted);
      line-height: 1.5;
    }

    .opt-bearer-row {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .opt-bearer-input {
      flex: 1;
      background: var(--agi-ext-bg);
      border: 1px solid var(--agi-ext-border);
      border-radius: 10px;
      padding: 8px 12px;
      font-size: 14px;
      color: var(--agi-ext-text);
      font-family: 'Mona Sans Mono', ui-monospace, monospace;
      outline: none;
    }

    .opt-blocked-sites-body { flex: 1; min-width: 0; }
    .opt-blocked-sites-form { display: flex; gap: 8px; align-items: center; margin: 10px 0 6px; }
    .opt-blocked-sites-input { font-family: inherit; font-size: 14px; }

    .opt-bearer-input::placeholder { color: var(--agi-ext-text-placeholder); }

    /* ── Chrome settings visual system ──────────────────────────────────── */
    body {
      color-scheme: dark;
      background: var(--agi-ext-bg);
      letter-spacing: -0.005em;
    }

    @media (prefers-color-scheme: light) {
      body { color-scheme: light; }
    }

    button,
    input,
    textarea,
    select { font: inherit; }

    button:focus-visible,
    a:focus-visible {
      outline: 2px solid var(--agi-ext-focus);
      outline-offset: 2px;
    }

    .opt-shell {
      display: grid;
      grid-template-columns: 238px minmax(0, 1fr);
      min-height: 100vh;
    }

    .opt-sidebar {
      position: sticky;
      top: 0;
      height: 100vh;
      display: flex;
      flex-direction: column;
      gap: 26px;
      padding: 26px 18px 22px;
      border-right: 1px solid var(--agi-ext-border);
      background: var(--agi-ext-bg);
    }

    .opt-brand {
      display: flex;
      align-items: center;
      gap: 10px;
      min-height: 34px;
      padding: 0 8px;
    }

    .opt-brand-mark {
      width: 28px;
      height: 28px;
      object-fit: contain;
    }

    .opt-brand-name {
      color: var(--agi-ext-text);
      font-size: 18px;
      font-weight: 650;
      letter-spacing: -0.025em;
    }

    .opt-nav {
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .opt-nav-item {
      display: flex;
      align-items: center;
      gap: 12px;
      width: 100%;
      min-height: 40px;
      padding: 0 12px;
      border: 0;
      border-radius: 11px;
      background: transparent;
      color: var(--agi-ext-text-muted);
      cursor: pointer;
      font-size: 15px;
      text-align: left;
      transition: background 140ms ease, color 140ms ease;
    }

    .opt-nav-item:hover {
      background: var(--agi-ext-hover);
      color: var(--agi-ext-text);
    }

    .opt-nav-item.active {
      background: color-mix(in srgb, var(--agi-ext-accent) 9%, transparent);
      color: var(--agi-ext-accent-text);
      font-weight: 560;
    }

    .opt-page {
      width: 100%;
      max-width: 880px;
      margin: 0 auto;
      padding: clamp(40px, 7vw, 80px) 48px 80px;
      gap: 36px;
    }

    .opt-header {
      justify-content: space-between;
      gap: 24px;
      padding: 0 2px 14px;
      border-bottom: 0;
    }

    .opt-header-title {
      font-size: 36px;
      font-weight: 600;
      letter-spacing: -0.036em;
      line-height: 1.12;
    }

    .opt-header-sub {
      margin-top: 10px;
      font-size: 16px;
      line-height: 1.5;
    }

    .opt-header-account {
      min-height: 40px;
      padding: 0 15px;
      border: 1px solid var(--agi-ext-border);
      border-radius: 10px;
      background: var(--agi-ext-raised);
      font-weight: 540;
      color: var(--agi-ext-text);
      cursor: pointer;
      white-space: nowrap;
      transition: background 140ms ease, border-color 140ms ease;
    }

    .opt-header-account:hover {
      border-color: var(--agi-ext-border-control);
      background: var(--agi-ext-hover);
    }

    .opt-section {
      scroll-margin-top: 72px;
      padding-bottom: 28px;
      border: 0;
      border-radius: 0;
      background: none;
      box-shadow: none;
      overflow: visible;
    }

    .opt-section-header {
      display: flex;
      align-items: center;
      padding: 0 0 16px;
      border-bottom: 1px solid var(--agi-ext-border);
    }

    .opt-section-title {
      color: var(--agi-ext-text);
      font-size: 22px;
      font-weight: 600;
      letter-spacing: -0.026em;
      line-height: 1.25;
    }
    .opt-section-hint { color: var(--agi-ext-text-placeholder); font-size: 14px; line-height: 1.4; }
    .opt-section-words { min-width: 0; }
    .opt-tile {
      --tile: var(--agi-ext-text-muted);
      display: grid;
      flex: none;
      place-items: center;
      width: 22px;
      height: 22px;
      color: var(--tile);
    }
    .opt-site-tile {
      width: 28px;
      height: 28px;
      border-radius: 7px;
      background: var(--agi-ext-hover);
      color: var(--agi-ext-text);
      font-size: 14px;
      font-weight: 600;
      text-transform: uppercase;
    }
    .opt-tile[data-tone='success'] { --tile: var(--agi-ext-success-text); }
    .opt-tile[data-tone='danger'] { --tile: var(--agi-ext-danger-text); }

    .opt-row {
      min-height: 68px;
      padding: 16px 0;
      border-bottom-color: var(--agi-ext-border);
    }

    .opt-row-label { font-size: 15px; font-weight: 560; }
    .opt-row.has-tile { justify-content: flex-start; }
    .opt-row.has-tile > .opt-tile { align-self: flex-start; }
    .opt-row.has-tile > .opt-tile + * { flex: 1; min-width: 0; }
    .opt-access-details > summary { display: flex; align-items: center; gap: 22px; list-style: none; }
    .opt-access-details > summary::-webkit-details-marker { display: none; }
    .opt-access-details > summary::before {
      content: '';
      width: 7px;
      height: 7px;
      margin-inline-start: 7px;
      border-inline-end: 1.8px solid currentColor;
      border-block-end: 1.8px solid currentColor;
      transform: rotate(-45deg);
      transition: transform 140ms ease;
    }
    .opt-access-details[open] > summary::before { transform: rotate(45deg); }
    select.opt-policy-select,
    .opt-field select {
      appearance: none;
      padding-inline-end: 36px;
      background-image: linear-gradient(45deg, transparent 50%, var(--agi-ext-text-muted) 50%), linear-gradient(-45deg, transparent 50%, var(--agi-ext-text-muted) 50%);
      background-position: right 18px center, right 13px center;
      background-size: 5px 5px;
      background-repeat: no-repeat;
      font-weight: 520;
    }
    .opt-shortcut-list > .opt-allowlist-empty { padding: 0 0 15px; }
    .opt-row button { white-space: nowrap; }
    .opt-section-status:not(:empty) { padding: 15px 0 0; margin-top: 0; }
    .opt-row-hint { max-width: 680px; margin-top: 4px; font-size: 14px; line-height: 1.5; }

    .opt-toggle {
      width: 42px;
      height: 24px;
      border: 1px solid var(--agi-ext-border-strong);
      border-radius: 999px;
      background: var(--agi-ext-overlay);
    }

    .opt-toggle::after {
      width: 16px;
      height: 16px;
      top: 3px;
      left: 3px;
    }

    .opt-toggle:checked::after { transform: translateX(18px); }

    .opt-allowlist-body,
    .opt-bearer-body { padding: 17px 0 20px; }

    .opt-allowlist-help,
    .opt-bearer-help { max-width: 720px; font-size: 14px; }

    .opt-allowlist-current-row { margin-top: 14px; }

    .opt-field input,
    .opt-field textarea,
    .opt-field select,
    .opt-bearer-input {
      border-color: var(--agi-ext-border);
      background: var(--agi-ext-raised);
    }

    .opt-allowlist-list { gap: 0; }
    .opt-allowlist-empty + .opt-btn-secondary,
    .opt-allowlist-list + .opt-btn-secondary { margin-top: 10px; }
    .opt-allowlist-item { min-height: 60px; gap: 12px; padding: 10px 0; border: 0; border-radius: 0; background: transparent; }
    .opt-allowlist-item-origin { display: grid; line-height: 1.35; }
    .opt-site-name { overflow: hidden; text-overflow: ellipsis; font-size: 15px; font-weight: 540; }
    .opt-site-state { overflow: hidden; text-overflow: ellipsis; color: var(--agi-ext-text-placeholder); font-size: 14px; }
    .opt-allowlist-item + .opt-allowlist-item { border-top: 1px solid var(--agi-ext-border); }
    .opt-allowlist-item-remove { width: 28px; height: 28px; border-radius: 8px; font-size: 18px; }
    .opt-allowlist-item-remove:hover { background: var(--agi-ext-hover); }
    .opt-allowlist-toggle-btn,
    .opt-btn-danger,
    .opt-btn-primary {
      min-height: 36px;
      padding: 7px 14px;
      border-radius: 10px;
    }

    .opt-profile-grid {
      padding: 18px 0;
      gap: 15px 18px;
    }

    .opt-field { gap: 7px; }
    .opt-field label { font-size: 14px; }
    .opt-field input,
    .opt-field textarea,
    .opt-field select,
    .opt-bearer-input {
      min-height: 40px;
      padding: 9px 11px;
      border-radius: 10px;
    }

    .opt-profile-actions { padding: 14px 0 18px; }

    .opt-shortcuts-table td,
    .opt-shortcuts-table th {
      padding: 14px 22px 14px 0;
      font-size: 14px;
    }

    kbd { min-width: 25px; padding: 3px 7px; border-radius: 7px; text-align: center; }
    .opt-link { font-size: 14px; text-decoration: none; }
    button.opt-link {
      appearance: none;
      padding: 0;
      border: 0;
      background: none;
      font-family: inherit;
      cursor: pointer;
    }
    button.opt-link:disabled { color: var(--agi-ext-text-muted); cursor: default; text-decoration: none; }
    .opt-version { padding-top: 4px; }
    .opt-approval-history,
    .opt-shortcuts-table + .opt-save-status { padding-inline: 0; }

    summary.opt-section-header {
      position: relative;
      padding-inline-end: 56px;
      list-style: none;
      cursor: pointer;
    }
    summary.opt-section-header::-webkit-details-marker { display: none; }
    summary.opt-section-header::after {
      content: '';
      position: absolute;
      inset-inline-end: 8px;
      top: 8px;
      width: 8px;
      height: 8px;
      border-inline-end: 2px solid var(--agi-ext-text-muted);
      border-block-end: 2px solid var(--agi-ext-text-muted);
      transform: rotate(45deg);
    }
    details[open] > summary.opt-section-header::after { top: 12px; transform: rotate(-135deg); }
    summary.opt-section-header:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 4px; border-radius: 6px; }

    /* The caret says where the typing goes, so a field's edge only firms up a little. The clear outline
       is drawn in forced colours, where the edge does not change. */
    :is(textarea, input:not([type='checkbox'])):focus-visible {
      border-color: color-mix(in srgb, var(--agi-ext-border-control) 35%, var(--agi-ext-border));
      outline: 2px solid transparent;
    }
    select:focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }

    @media (max-width: 900px) {
      .opt-shell { grid-template-columns: 204px minmax(0, 1fr); }
      .opt-page { padding: 34px 30px 52px; }
    }

    @media (max-width: 700px) {
      .opt-shell { display: block; }
      .opt-sidebar {
        position: sticky;
        z-index: 20;
        width: 100%;
        height: auto;
        flex-direction: row;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-right: 0;
        border-bottom: 1px solid var(--agi-ext-border);
        overflow: hidden;
      }
      .opt-brand { padding: 0 6px 0 0; }
      .opt-brand-name { display: none; }
      .opt-nav {
        flex: 1 1 auto;
        min-width: 0;
        flex-direction: row;
        gap: 4px;
        overflow-x: auto;
        scrollbar-width: none;
      }
      .opt-nav::-webkit-scrollbar { display: none; }
      .opt-nav-item { width: auto; min-height: 36px; padding-inline: 11px; white-space: nowrap; }
      .opt-page { padding: 28px 16px 42px; }
      .opt-header { align-items: flex-start; }
      .opt-header-title { font-size: 23px; }
      .opt-header-account { min-height: 36px; padding-inline: 11px; }
      .opt-row:has(.opt-policy-select) { flex-direction: column; align-items: stretch; gap: 12px; }
      .opt-policy-select { width: 100%; max-width: none; }
    }

    @media (max-width: 420px) {
      .opt-sidebar {
        gap: 4px;
        padding-inline: 6px;
      }

      .opt-brand {
        flex: 0 0 22px;
        padding: 0;
      }

      .opt-brand-mark {
        width: 22px;
        height: 22px;
      }

      .opt-nav {
        gap: 1px;
      }

      .opt-nav-item {
        min-height: 34px;
        padding-inline: 5px;
        font-size: 14px;
        letter-spacing: -0.02em;
        text-align: center;
      }
    }
  `);
  document.adoptedStyleSheets = [sheet];
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'style') {
      for (const decl of v.split(';')) {
        const idx = decl.indexOf(':');
        if (idx === -1) continue;
        const prop = decl.slice(0, idx).trim();
        const val = decl.slice(idx + 1).trim();
        if (prop && val) node.style.setProperty(prop, val);
      }
    } else {
      node.setAttribute(k, v);
    }
  }
  if (text !== undefined) node.textContent = text;
  return node;
}

async function loadAllowlist(): Promise<string[]> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(SITE_ALLOWLIST_STORAGE_KEY, (result) => {
      const runtimeError = chrome.runtime.lastError;
      if (runtimeError) {
        reject(new Error(runtimeError.message || 'Approved sites could not be read.'));
        return;
      }
      resolve(sanitizeApprovedSiteOrigins(result[SITE_ALLOWLIST_STORAGE_KEY]));
    });
  });
}

async function saveAllowlist(list: string[]): Promise<void> {
  await saveApprovedSites(list);
}

const NAV_ICONS: Readonly<Record<string, string>> = {
  'opt-permissions': ShieldCheck,
  'opt-shortcuts': Zap,
  'opt-options': SlidersHorizontal,
  'opt-account': UserRound,
  'opt-help': CircleHelp,
};

/** What each settings section is about, in one line under its name. */
const SECTION_HINTS: Readonly<Record<string, string>> = {
  'opt-permissions': 'Which sites AGI may read and act on',
  'opt-shortcuts': 'Prompts and recorded steps you can run again',
  'opt-options': 'How the panel behaves',
  'opt-keyboard': 'Keys that work in every tab',
  'opt-appearance': 'Light, dark, or like your computer',
  'opt-account': 'Who is signed in on this browser',
  'opt-preferences': 'Details AGI may type into forms',
  'opt-privacy': 'What AGI can reach and what it keeps',
  'opt-help': 'Guides, contact, reports and diagnostics',
};

/** The rows people look for most, each with a picture of what it switches. */
const ROW_MARKS: Readonly<Record<string, string>> = {
  'opt-all-sites-label': Globe,
  'opt-site-policy-label': MousePointerClick,
  'opt-history-label': History,
  'opt-blocked-sites-label': ShieldBan,
  'opt-notif-label': Bell,
  'opt-microphone-label': Mic,
  'opt-read-aloud-label': Volume2,
  'opt-dictation-label': Languages,
  'opt-in-page-label': PanelsTopLeft,
  'opt-theme-label': Palette,
};

function markRows(page: HTMLElement): void {
  for (const [labelId, icon] of Object.entries(ROW_MARKS)) {
    const row = page.querySelector(`#${labelId}`)?.closest('.opt-row');
    if (!row || row.querySelector('.opt-tile')) continue;
    const tile = el('span', { class: 'opt-tile' });
    tile.appendChild(renderIcon(icon, 20));
    row.prepend(tile);
    row.classList.add('has-tile');
  }
}

function markSections(page: HTMLElement): void {
  for (const [id, hint] of Object.entries(SECTION_HINTS)) {
    const title = page.querySelector<HTMLElement>(`#${id} .opt-section-title`);
    if (!title || title.closest('.opt-section-words')) continue;
    const words = el('div', { class: 'opt-section-words' });
    title.replaceWith(words);
    words.append(title, el('div', { class: 'opt-section-hint' }, hint));
  }
}

function buildPage(): void {
  injectStyles();

  const shell = el('div', { class: 'opt-shell' });
  const sidebar = el('aside', { class: 'opt-sidebar', 'aria-label': 'Settings navigation' });
  const brand = el('div', { class: 'opt-brand' });
  brand.appendChild(
    el('img', {
      class: 'opt-brand-mark',
      src: chrome.runtime.getURL('icons/icon32.png'),
      alt: '',
      width: '28',
      height: '28',
    }),
  );
  brand.appendChild(el('span', { class: 'opt-brand-name' }, chrome.runtime.getManifest().name));
  sidebar.appendChild(brand);

  const nav = el('nav', { class: 'opt-nav' });
  const navItems = optionsDestinations();
  const navButtons: HTMLButtonElement[] = [];
  let shortcutsSection: ShortcutsSection | null = null;

  const showSettingsSection = (target: string, focus = true): void => {
    const section = document.getElementById(target);
    const destination = navItems.find((item) => item.target === target);
    if (!section || !destination) return;
    const visible = destination.sections ?? [target];
    for (const candidate of page.querySelectorAll<HTMLElement>('.opt-section'))
      candidate.hidden = !visible.includes(candidate.id);
    shortcutsSection?.setActive(visible.includes('opt-shortcuts'));
    const selectedButton = navButtons.find((button) => button.dataset['target'] === target);
    if (selectedButton) setActiveNavButton(selectedButton);
    if (!focus) return;
    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    section.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
    const heading = section.querySelector<HTMLElement>('h2');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  };

  const setActiveNavButton = (active: HTMLButtonElement): void => {
    for (const button of navButtons) {
      const selected = button === active;
      button.classList.toggle('active', selected);
      if (selected) button.setAttribute('aria-current', 'location');
      else button.removeAttribute('aria-current');
    }
  };

  for (const [index, item] of navItems.entries()) {
    const navButton = el(
      'button',
      {
        class: `opt-nav-item${index === 0 ? ' active' : ''}`,
        type: 'button',
        'data-target': item.target,
        'aria-controls': item.target,
        ...(index === 0 ? { 'aria-current': 'location' } : {}),
      },
      item.label,
    ) as HTMLButtonElement;
    navButton.prepend(renderIcon(NAV_ICONS[item.target] ?? SlidersHorizontal, 18));
    navButton.addEventListener('click', () => {
      showSettingsSection(item.target);
      navButton.scrollIntoView({ behavior: 'auto', block: 'nearest', inline: 'center' });
    });
    navButtons.push(navButton);
    nav.appendChild(navButton);
  }
  sidebar.appendChild(nav);

  const page = el('main', { class: 'opt-page' });

  const header = el('div', { class: 'opt-header' });
  const headerText = el('div');
  headerText.appendChild(
    el('h1', { class: 'opt-header-title' }, `${chrome.runtime.getManifest().name} settings`),
  );
  headerText.appendChild(
    el(
      'div',
      { class: 'opt-header-sub' },
      'Manage browser permissions, preferences, and account access.',
    ),
  );
  header.appendChild(headerText);
  const headerAccountButton = el(
    'button',
    { class: 'opt-header-account', type: 'button' },
    'Account',
  ) as HTMLButtonElement;
  headerAccountButton.addEventListener('click', () => {
    showSettingsSection('opt-account');
  });
  header.appendChild(headerAccountButton);
  page.appendChild(header);

  page.appendChild(
    createOptionsSection({
      get: (key: string | Record<string, unknown>) => chrome.storage.local.get(key),
      set: (items: Record<string, unknown>) => chrome.storage.local.set(items),
    }),
  );
  page.appendChild(createKeyboardSection());

  page.appendChild(
    createAppearanceSection({
      get: (key) => chrome.storage.local.get(key),
      set: (items) => chrome.storage.local.set(items),
    }).element,
  );

  const permSection = el('section', { class: 'opt-section', id: 'opt-permissions' });
  const permHeader = el('div', { class: 'opt-section-header' });
  permHeader.appendChild(el('h2', { class: 'opt-section-title' }, 'Permissions'));
  permSection.appendChild(permHeader);

  permSection.appendChild(createAllSitesRow().element);

  const accessDetails = el('details', { class: 'opt-access-details' });
  accessDetails.appendChild(el('summary', {}, 'How browser access works'));
  accessDetails.appendChild(
    el(
      'div',
      { class: 'opt-row-hint' },
      `${AUTO_MODE_DISCLOSURE} Computer use uses Chrome DevTools Protocol (CDP) only after you start a run on a site your approval covers (the one approval you gave when you started, or one you gave that site). The debugger stays attached for the run’s page observation and actions, then detaches when the run ends. AGI does not expose an unrestricted CDP developer mode.`,
    ),
  );
  permSection.appendChild(accessDetails);

  const sitePolicySection = createSitePermissionPolicySection({
    get: (key) => chrome.storage.local.get(key),
    set: (items) => chrome.storage.local.set(items),
    onChanged: (listener) =>
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === 'local') listener(changes);
      }),
  });
  permSection.appendChild(sitePolicySection.element);
  permSection.appendChild(createHistoryAccessRow().element);
  const blockedSites = createBlockedSitesSection();
  permSection.appendChild(blockedSites.element);

  const allowlistBody = el('div', { class: 'opt-allowlist-body' });
  allowlistBody.appendChild(el('div', { class: 'opt-row-label' }, 'Approved sites'));
  allowlistBody.appendChild(
    el(
      'p',
      { class: 'opt-allowlist-help' },
      'Approve a site so AGI can act on it, and remove it any time.',
    ),
  );

  const currentRow = el('div', { class: 'opt-allowlist-current-row' });
  const currentOriginLabel = el(
    'span',
    { class: 'opt-allowlist-origin', id: 'opt-current-origin' },
    ', ',
  );
  const addBtn = el(
    'button',
    { class: 'opt-allowlist-toggle-btn', id: 'opt-add-btn' },
    'Add',
  ) as HTMLButtonElement;
  addBtn.disabled = true;
  let currentSiteOrigin: string | null = null;
  currentRow.appendChild(currentOriginLabel);
  currentRow.appendChild(addBtn);
  allowlistBody.appendChild(currentRow);

  const consentPrompt = el('div', {
    class: 'opt-allowlist-consent',
    id: 'opt-browser-control-consent',
    role: 'group',
    'aria-labelledby': 'opt-browser-control-consent-headline',
  });
  consentPrompt.hidden = true;
  consentPrompt.appendChild(
    el(
      'div',
      {
        class: 'opt-allowlist-consent-headline',
        id: 'opt-browser-control-consent-headline',
      },
      BROWSER_CONTROL_CONSENT_HEADLINE,
    ),
  );
  const consentOriginLine = el('div', { class: 'opt-allowlist-help' }, '');
  consentPrompt.appendChild(consentOriginLine);
  consentPrompt.appendChild(
    el('div', { class: 'opt-allowlist-help' }, BROWSER_CONTROL_CONSENT_BODY),
  );
  const consentActions = el('div', { class: 'opt-allowlist-consent-actions' });
  const consentGrantBtn = el(
    'button',
    { class: 'opt-allowlist-toggle-btn', id: 'opt-browser-control-grant-btn', type: 'button' },
    'Grant full browser control',
  ) as HTMLButtonElement;
  const consentCancelBtn = el(
    'button',
    {
      class: 'opt-allowlist-toggle-btn remove',
      id: 'opt-browser-control-cancel-btn',
      type: 'button',
    },
    'Cancel',
  ) as HTMLButtonElement;
  consentActions.appendChild(consentGrantBtn);
  consentActions.appendChild(consentCancelBtn);
  consentPrompt.appendChild(consentActions);
  allowlistBody.appendChild(consentPrompt);

  const allowlistUl = el('ul', { class: 'opt-allowlist-list', id: 'opt-allowlist-list' });
  const allowlistEmpty = el(
    'p',
    { class: 'opt-allowlist-empty', id: 'opt-allowlist-empty', hidden: '' },
    'No approved sites yet.',
  );
  const allowlistStatus = el('p', {
    class: 'opt-save-status',
    role: 'status',
    'aria-live': 'polite',
    'aria-atomic': 'true',
  });
  allowlistBody.appendChild(allowlistUl);
  allowlistBody.appendChild(allowlistEmpty);
  allowlistBody.appendChild(allowlistStatus);

  function setAllowlistStatus(message: string, error = false): void {
    allowlistStatus.textContent = message;
    allowlistStatus.className = `opt-save-status${error ? ' error' : ''}`;
  }

  async function refreshAllowlist(): Promise<void> {
    const origins = await loadAllowlist();
    const controlled = await readBrowserControlConsent();
    const policy = await loadSitePolicyInput();
    const withheldBy = (origin: string): string | null => {
      const evaluation = evaluateSitePolicy(policy, origin, 'automation');
      if (evaluation.allowed || evaluation.reason === 'not-allowlisted') return null;
      return sitePolicyDenialMessage(evaluation, '');
    };
    allowlistUl.replaceChildren();
    allowlistEmpty.hidden = origins.length > 0;
    for (const origin of origins) {
      const li = el('li', { class: 'opt-allowlist-item' });
      const acts = controlled.includes(origin);
      const withheld = withheldBy(origin);
      const originSpan = el('span', { class: 'opt-allowlist-item-origin' });
      originSpan.append(
        el('span', { class: 'opt-site-name' }, origin),
        el(
          'span',
          { class: 'opt-site-state' },
          withheld ?? (acts ? 'AGI can read and act here' : 'Approved'),
        ),
      );
      const host = new URL(origin).hostname.replace(/^www\./, '');
      const tile = el(
        'span',
        { class: 'opt-tile opt-site-tile', 'aria-hidden': 'true' },
        host.charAt(0),
      );
      const removeBtn = el(
        'button',
        {
          class: 'opt-allowlist-item-remove',
          title: `Remove ${origin}`,
          'aria-label': `Remove ${origin}`,
        },
        '×',
      ) as HTMLButtonElement;
      removeBtn.addEventListener('click', async () => {
        removeBtn.disabled = true;
        setAllowlistStatus(`Removing ${origin}…`);
        try {
          const list = await loadAllowlist();
          await saveAllowlist(list.filter((o) => o !== origin));
          await revokeBrowserControlConsent(origin);

          await removeBrowserControlHostPermission(origin);
          await refreshAllowlist();
          setAllowlistStatus(`${origin} removed. Browser control for it was revoked.`);
        } catch (error: unknown) {
          removeBtn.disabled = false;
          setAllowlistStatus(
            error instanceof Error ? error.message : 'Could not update approved sites.',
            true,
          );
        }
      });
      li.append(tile, originSpan, removeBtn);
      allowlistUl.appendChild(li);
    }
    if (currentSiteOrigin) {
      const isAdded = origins.includes(currentSiteOrigin);
      const withheld = withheldBy(currentSiteOrigin);
      addBtn.textContent = isAdded ? 'Remove' : 'Add';
      addBtn.className = isAdded ? 'opt-allowlist-toggle-btn remove' : 'opt-allowlist-toggle-btn';
      addBtn.disabled = !isAdded && withheld !== null;
      if (addBtn.disabled && withheld) addBtn.title = withheld;
      else addBtn.removeAttribute('title');
    } else {
      addBtn.textContent = 'Add';
      addBtn.className = 'opt-allowlist-toggle-btn';
      addBtn.disabled = true;
    }
  }

  chrome.tabs.query({}, (tabs) => {
    currentSiteOrigin = selectApprovedSiteOrigin(tabs);
    if (currentSiteOrigin) {
      currentOriginLabel.textContent = currentSiteOrigin;
      addBtn.disabled = false;
    } else {
      currentOriginLabel.textContent = 'No site open';
      addBtn.disabled = true;
      addBtn.title = 'Open a website in a tab, then reopen Options to approve it.';
    }
    void refreshAllowlist().catch((error: unknown) => {
      addBtn.disabled = true;
      setAllowlistStatus(
        error instanceof Error ? error.message : 'Approved sites could not be loaded.',
        true,
      );
    });
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes[USER_SITE_BLOCKLIST_STORAGE_KEY]) void blockedSites.refresh();
    if (changes[SITE_ALLOWLIST_STORAGE_KEY]) void refreshAllowlist().catch(() => undefined);
  });

  function closeConsentPrompt(): void {
    consentPrompt.hidden = true;
    consentGrantBtn.disabled = false;
    addBtn.disabled = false;
  }

  consentCancelBtn.addEventListener('click', () => {
    closeConsentPrompt();
    setAllowlistStatus('Nothing was approved. Browser control was not granted.');
  });

  consentGrantBtn.addEventListener('click', async () => {
    const origin = normalizeApprovedSiteOrigin(currentSiteOrigin);
    if (!origin) return;
    if (isExtensionAccountOrigin(origin)) {
      closeConsentPrompt();
      setAllowlistStatus(ACCOUNT_ORIGIN_REFUSAL, true);
      return;
    }
    // Chrome spends the user gesture on the first await, so the site-access
    // prompt has to be raised before any storage read. Nothing is recorded
    // unless Chrome itself grants the host, the extension's own record must
    // never be the only thing authorizing DevTools-Protocol reach.
    const hostGranted = await requestBrowserControlHostPermission(origin);
    consentGrantBtn.disabled = true;
    if (!hostGranted) {
      consentGrantBtn.disabled = false;
      setAllowlistStatus(
        `Chrome did not grant site access for ${origin}, so browser control was not enabled.`,
        true,
      );
      return;
    }
    setAllowlistStatus('Saving approved sites…');
    try {
      const list = await loadAllowlist();
      if (!list.includes(origin)) list.push(origin);
      await saveAllowlist(list);
      await grantBrowserControlConsent(origin);
      blockedSites.status.textContent = '';
      closeConsentPrompt();
      await refreshAllowlist();
      setAllowlistStatus(`${origin} approved with full browser control.`);
    } catch (error: unknown) {
      await removeBrowserControlHostPermission(origin);
      consentGrantBtn.disabled = false;
      setAllowlistStatus(
        error instanceof Error ? error.message : 'Could not update approved sites.',
        true,
      );
    }
  });

  addBtn.addEventListener('click', async () => {
    const origin = normalizeApprovedSiteOrigin(currentSiteOrigin);
    if (!origin) return;
    const list = await loadAllowlist();
    if (!list.includes(origin) && isExtensionAccountOrigin(origin)) {
      setAllowlistStatus(ACCOUNT_ORIGIN_REFUSAL, true);
      return;
    }
    if (!list.includes(origin)) {
      consentOriginLine.textContent = origin;
      consentPrompt.hidden = false;
      addBtn.disabled = true;
      const blockedList = await readUserSiteBlocklist().catch(() => [] as string[]);
      const covering = blockedList.find((entry) => urlBlockedBy(origin, [entry]));
      if (covering !== undefined && covering !== blockedHostOf(origin)) {
        // Blocked on another name: approving it would not lift that block, so it is refused here.
        closeConsentPrompt();
        setAllowlistStatus(
          `${origin} is blocked because you blocked ${covering}. Remove that block first, then approve it.`,
          true,
        );
        return;
      }
      setAllowlistStatus(
        covering !== undefined
          ? `Granting browser control will remove ${covering} from your blocked sites. That block covers every address under it (www., other subdomains, http, https and any port), so all of them are unblocked, not only ${origin}.`
          : `Confirm browser control for ${origin} to approve it.`,
      );
      consentGrantBtn.focus();
      return;
    }
    addBtn.disabled = true;
    setAllowlistStatus('Saving approved sites…');
    try {
      await saveAllowlist(list.filter((o) => o !== origin));
      await revokeBrowserControlConsent(origin);

      await removeBrowserControlHostPermission(origin);
      await refreshAllowlist();
      setAllowlistStatus(`${origin} removed. Browser control for it was revoked.`);
    } catch (error: unknown) {
      addBtn.disabled = false;
      setAllowlistStatus(
        error instanceof Error ? error.message : 'Could not update approved sites.',
        true,
      );
    }
  });

  permSection.appendChild(allowlistBody);
  permSection.appendChild(
    createApprovalHistorySection({
      gateway: FREE_TRIAL_GATEWAY,
      getAuthToken,
      headers: platformRequestHeaders,
      openTab: (url) => void chrome.tabs.create({ url }),
    }).element,
  );
  page.appendChild(permSection);

  page.appendChild(
    createDataHandlingSection(
      {
        get: (key) => chrome.storage.local.get(key),
        set: (items) => chrome.storage.local.set(items),
      },
      `${FREE_TRIAL_GATEWAY}${PRODUCT_ANALYTICS_CHOICES_PATH}?from=chrome-extension`,
    ).element,
  );

  const accountSection = el('section', { class: 'opt-section', id: 'opt-account' });
  const accountHeader = el('div', { class: 'opt-section-header' });
  accountHeader.appendChild(el('h2', { class: 'opt-section-title' }, 'Account'));
  accountSection.appendChild(accountHeader);

  const accountStatus = el('div', {
    class: 'opt-row-hint opt-section-status',
    role: 'status',
    'aria-live': 'polite',
  });
  accountSection.appendChild(accountStatus);
  const renderAccountRow = (signedIn: boolean, unavailable = false, loading = false): void => {
    if (signedIn) accountStatus.textContent = '';
    accountSection.querySelector('.opt-row')?.remove();
    const accountRow = el('div', { class: 'opt-row' });
    const accountLeft = el('div');

    if (loading) {
      accountLeft.appendChild(el('div', { class: 'opt-row-label' }, 'Account'));
      accountLeft.appendChild(el('div', { class: 'opt-row-hint' }, 'Checking your account…'));
      accountRow.appendChild(accountLeft);
      accountSection.appendChild(accountRow);
      return;
    }

    if (!signedIn) {
      accountLeft.appendChild(el('div', { class: 'opt-row-label' }, 'Sign in'));
      accountLeft.appendChild(
        el(
          'div',
          { class: 'opt-row-hint' },
          unavailable
            ? 'Account status is temporarily unavailable. Browser-local settings remain available.'
            : isClerkExtensionAuthConfigured()
              ? 'Use your AGI account for Managed Cloud chat and models.'
              : 'AGI account sign-in is not configured in this development build.',
        ),
      );
      accountRow.appendChild(accountLeft);

      const signInBtn = el(
        'button',
        { class: 'opt-btn-primary', id: 'opt-signin-btn' },
        isClerkExtensionAuthConfigured() ? 'Sign in' : 'Unavailable',
      ) as HTMLButtonElement;
      signInBtn.disabled = !isClerkExtensionAuthConfigured();
      let signInAction: 'open' | 'check' = 'open';
      signInBtn.addEventListener('click', async () => {
        const action = signInAction;
        signInBtn.textContent = action === 'open' ? 'Opening…' : 'Checking…';
        signInBtn.disabled = true;
        try {
          if (action === 'open') {
            await openClerkSignIn();
            signInAction = 'check';
            signInBtn.textContent = 'Check sign-in';
            signInBtn.disabled = false;
            return;
          }

          await beginOptionsAccountRefresh(
            getAuthToken,
            ({ signedIn: s2, unavailable: u2, loading: l2 }) => renderAccountRow(s2, u2, l2),
          );
        } catch {
          signInBtn.textContent = action === 'open' ? 'Sign in' : 'Check sign-in';
          signInBtn.disabled = false;
        }
      });
      accountRow.appendChild(signInBtn);
      accountSection.appendChild(accountRow);
      return;
    }

    accountLeft.appendChild(el('div', { class: 'opt-row-label' }, 'Log out'));
    accountLeft.appendChild(el('div', { class: 'opt-row-hint' }, logoutHint(t)));
    accountRow.appendChild(accountLeft);

    const logout = createLogoutControl({
      signOut: signOutOfAccount,
      signedOut: () => {
        shortcutsSection?.accountChanged();
        renderAccountRow(false);
      },
      status: accountStatus,
      t,
    });
    accountRow.appendChild(logout.button);
    accountRow.appendChild(logout.cancel);
    accountSection.appendChild(accountRow);
  };

  page.appendChild(accountSection);

  page.appendChild(createAccountLinksSection());
  page.appendChild(createDesktopSection());

  const profileSection = el('details', { class: 'opt-section', id: 'opt-preferences' });
  const profileHeader = el('summary', { class: 'opt-section-header' });
  profileHeader.appendChild(
    el('h2', { class: 'opt-section-title' }, 'Autofill profile (optional)'),
  );
  profileHeader.appendChild(
    el(
      'div',
      { class: 'opt-row-hint', style: 'padding-top:4px' },
      'Saved on this device. When you ask chat to use it on a form, contact details are sent with that request. Log out, Delete profile or another account signing in removes the saved copy.',
    ),
  );
  profileSection.appendChild(profileHeader);
  const profileHiddenNotice = el(
    'p',
    { class: 'opt-row-hint', id: 'opt-profile-hidden', role: 'status', style: 'padding:12px 0' },
    'Your saved profile is hidden while you are signed out. Sign in to the same account, then reload this page to see it.',
  );
  profileHiddenNotice.hidden = true;
  profileSection.appendChild(profileHiddenNotice);

  type ProfileKey =
    | 'firstName'
    | 'lastName'
    | 'email'
    | 'phone'
    | 'locationCity'
    | 'locationState'
    | 'locationCountry'
    | 'currentTitle'
    | 'currentCompany'
    | 'yearsOfExperience'
    | 'linkedinUrl'
    | 'githubUrl'
    | 'portfolioUrl'
    | 'workAuthorization'
    | 'salaryExpectation'
    | 'coverLetterText';

  const PROFILE_FIELDS: Array<{ key: ProfileKey; label: string; type?: string; full?: boolean }> = [
    { key: 'firstName', label: 'First name' },
    { key: 'lastName', label: 'Last name' },
    { key: 'email', label: 'Email', type: 'email' },
    { key: 'phone', label: 'Phone', type: 'tel' },
    { key: 'locationCity', label: 'City' },
    { key: 'locationState', label: 'State / Province' },
    { key: 'locationCountry', label: 'Country' },
    { key: 'currentTitle', label: 'Current title' },
    { key: 'currentCompany', label: 'Current company' },
    { key: 'yearsOfExperience', label: 'Years of experience', type: 'number' },
    { key: 'linkedinUrl', label: 'LinkedIn URL', type: 'url' },
    { key: 'githubUrl', label: 'GitHub URL', type: 'url' },
    { key: 'portfolioUrl', label: 'Portfolio / Website URL', type: 'url' },
    { key: 'workAuthorization', label: 'Work authorization' },
    { key: 'salaryExpectation', label: 'Salary expectation' },
    { key: 'coverLetterText', label: 'Cover letter (text)', full: true },
  ];

  const profileGrid = el('div', { class: 'opt-profile-grid' });
  const profileInputs: Partial<Record<ProfileKey, HTMLInputElement | HTMLTextAreaElement>> = {};

  for (const field of PROFILE_FIELDS) {
    const wrapper = el('div', { class: field.full ? 'opt-field full-width' : 'opt-field' });
    const label = el('label', { for: `profile-${field.key}` }, field.label);
    wrapper.appendChild(label);

    if (field.full) {
      const ta = el('textarea', { id: `profile-${field.key}`, rows: '4' }) as HTMLTextAreaElement;
      wrapper.appendChild(ta);
      profileInputs[field.key] = ta;
    } else {
      const input = el('input', {
        id: `profile-${field.key}`,
        type: field.type ?? 'text',
        autocomplete: 'off',
      }) as HTMLInputElement;
      wrapper.appendChild(input);
      profileInputs[field.key] = input;
    }
    profileGrid.appendChild(wrapper);
  }

  profileSection.appendChild(profileGrid);

  const profileActions = el('div', { class: 'opt-profile-actions' });
  const saveProfileBtn = el(
    'button',
    { class: 'opt-btn-primary' },
    'Save profile',
  ) as HTMLButtonElement;
  const saveStatus = el(
    'span',
    {
      id: 'opt-profile-status',
      class: 'opt-save-status',
      role: 'status',
      'aria-live': 'polite',
      'aria-atomic': 'true',
    },
    '',
  );
  const deleteProfileBtn = el(
    'button',
    { class: 'opt-btn-danger', id: 'opt-delete-profile-btn' },
    'Delete profile',
  ) as HTMLButtonElement;
  profileActions.appendChild(saveProfileBtn);
  profileActions.appendChild(deleteProfileBtn);
  profileActions.appendChild(saveStatus);
  profileSection.appendChild(profileActions);
  let profileStatusTimer: ReturnType<typeof setTimeout> | null = null;

  void Promise.all([loadAutofillProfile({ throwOnError: true }), autofillProfileHidden()])
    .then(([saved, hidden]) => {
      profileHiddenNotice.hidden = !hidden;
      for (const field of PROFILE_FIELDS) {
        const input = profileInputs[field.key];
        if (input && saved[field.key]) input.value = String(saved[field.key]);
      }
    })
    .catch(() => {
      saveStatus.textContent = 'Could not load the saved profile.';
      saveStatus.className = 'opt-save-status error';
    });

  let replaceProfileTimer: ReturnType<typeof setTimeout> | null = null;
  const resetReplaceProfile = (): void => {
    if (replaceProfileTimer !== null) clearTimeout(replaceProfileTimer);
    replaceProfileTimer = null;
    saveProfileBtn.classList.remove('is-confirm');
    saveProfileBtn.textContent = 'Save profile';
    saveProfileBtn.removeAttribute('aria-describedby');
  };
  // The notice stands for the fields being empty: signing in elsewhere does not fill this open page.
  const replacesHiddenProfile = async (): Promise<boolean> =>
    !profileHiddenNotice.hidden || (await autofillProfileHidden().catch(() => false));

  saveProfileBtn.addEventListener('click', async () => {
    if (!saveProfileBtn.classList.contains('is-confirm') && (await replacesHiddenProfile())) {
      if (profileStatusTimer !== null) clearTimeout(profileStatusTimer);
      profileStatusTimer = null;
      resetReplaceProfile();
      saveProfileBtn.classList.add('is-confirm');
      saveProfileBtn.textContent = 'Click again to replace';
      saveProfileBtn.setAttribute('aria-describedby', saveStatus.id);
      saveStatus.textContent =
        'Click again to replace the hidden profile with these fields. It cannot be recovered.';
      saveStatus.className = 'opt-save-status';
      replaceProfileTimer = setTimeout(() => {
        resetReplaceProfile();
        saveStatus.textContent = '';
      }, 4000);
      return;
    }
    resetReplaceProfile();
    const profile: Partial<Record<ProfileKey, string>> = {};
    for (const field of PROFILE_FIELDS) {
      const input = profileInputs[field.key];
      if (input?.value.trim()) profile[field.key] = input.value.trim();
    }
    saveProfileBtn.disabled = true;
    if (profileStatusTimer !== null) {
      clearTimeout(profileStatusTimer);
      profileStatusTimer = null;
    }
    saveStatus.textContent = 'Saving…';
    saveStatus.className = 'opt-save-status';
    try {
      await saveAutofillProfile(profile);
      profileHiddenNotice.hidden = true;
      saveStatus.textContent = 'Saved';
      saveStatus.className = 'opt-save-status saved';
      profileStatusTimer = setTimeout(() => {
        saveStatus.textContent = '';
        saveStatus.className = 'opt-save-status';
        profileStatusTimer = null;
      }, 2000);
    } catch {
      saveStatus.textContent = 'Could not save this profile. Please try again.';
      saveStatus.className = 'opt-save-status error';
    } finally {
      saveProfileBtn.disabled = false;
    }
  });

  let deleteProfileConfirmTimer: ReturnType<typeof setTimeout> | null = null;
  const resetDeleteProfileConfirm = (): void => {
    if (deleteProfileConfirmTimer !== null) {
      clearTimeout(deleteProfileConfirmTimer);
      deleteProfileConfirmTimer = null;
    }
    deleteProfileBtn.classList.remove('is-confirm');
    deleteProfileBtn.textContent = 'Delete profile';
    deleteProfileBtn.removeAttribute('aria-describedby');
  };
  deleteProfileBtn.addEventListener('click', async () => {
    if (!deleteProfileBtn.classList.contains('is-confirm')) {
      deleteProfileBtn.classList.add('is-confirm');
      deleteProfileBtn.textContent = 'Click again to delete';
      deleteProfileBtn.setAttribute('aria-describedby', saveStatus.id);
      saveStatus.textContent =
        'Click again to erase every saved profile field from this device. It cannot be recovered.';
      saveStatus.className = 'opt-save-status';
      deleteProfileConfirmTimer = setTimeout(() => {
        resetDeleteProfileConfirm();
        saveStatus.textContent = '';
      }, 4000);
      return;
    }
    resetDeleteProfileConfirm();
    deleteProfileBtn.disabled = true;
    if (profileStatusTimer !== null) {
      clearTimeout(profileStatusTimer);
      profileStatusTimer = null;
    }
    saveStatus.textContent = 'Deleting…';
    saveStatus.className = 'opt-save-status';
    try {
      await clearAutofillProfile();
      profileHiddenNotice.hidden = true;
      for (const field of PROFILE_FIELDS) {
        const input = profileInputs[field.key];
        if (input) input.value = '';
      }
      saveStatus.textContent = 'Deleted from this device';
      saveStatus.className = 'opt-save-status saved';
      profileStatusTimer = setTimeout(() => {
        saveStatus.textContent = '';
        saveStatus.className = 'opt-save-status';
        profileStatusTimer = null;
      }, 2000);
    } catch {
      saveStatus.textContent = 'Could not delete this profile. Please try again.';
      saveStatus.className = 'opt-save-status error';
    } finally {
      deleteProfileBtn.disabled = false;
    }
  });

  page.appendChild(profileSection);

  if (import.meta.env.DEV) {
    const bearerSection = el('section', { class: 'opt-section', id: 'opt-cloud-auth' });
    const bearerHeader = el('div', { class: 'opt-section-header' });
    bearerHeader.appendChild(el('h2', { class: 'opt-section-title' }, 'Computer Use, Cloud Auth'));
    bearerSection.appendChild(bearerHeader);

    const bearerBody = el('div', { class: 'opt-bearer-body' });
    bearerBody.appendChild(
      el(
        'p',
        { class: 'opt-bearer-help' },
        'Local-development fallback only. Production builds use the Clerk Chrome Extension SDK. ' +
          'Use a short-lived test token issued by your local gateway; never copy a browser session cookie.',
      ),
    );

    const bearerRow = el('div', { class: 'opt-bearer-row' });
    const bearerInput = el('input', {
      class: 'opt-bearer-input',
      type: 'password',
      placeholder: 'Paste Clerk JWT here…',
      id: 'opt-bearer-input',
      autocomplete: 'off',
    }) as HTMLInputElement;
    const saveBearerBtn = el('button', { class: 'opt-btn-primary' }, 'Save') as HTMLButtonElement;
    const clearBearerBtn = el(
      'button',
      { class: 'opt-btn-danger', style: 'margin-left:4px' },
      'Clear',
    ) as HTMLButtonElement;
    const bearerStatus = el('span', { class: 'opt-save-status' }, '');

    bearerRow.appendChild(bearerInput);
    bearerRow.appendChild(saveBearerBtn);
    bearerRow.appendChild(clearBearerBtn);
    bearerBody.appendChild(bearerRow);
    bearerBody.appendChild(bearerStatus);
    bearerSection.appendChild(bearerBody);

    chrome.storage.local.get([DEV_BEARER_KEY], (result) => {
      if (result[DEV_BEARER_KEY]) {
        bearerStatus.textContent = 'Token stored';
        bearerStatus.className = 'opt-save-status saved';
      }
    });

    saveBearerBtn.addEventListener('click', async () => {
      const val = bearerInput.value.trim();
      if (!val) return;
      await chrome.storage.local.set({ [DEV_BEARER_KEY]: val });
      bearerInput.value = '';
      bearerStatus.textContent = 'Token saved';
      bearerStatus.className = 'opt-save-status saved';
    });

    clearBearerBtn.addEventListener('click', async () => {
      await chrome.storage.local.remove([DEV_BEARER_KEY]);
      bearerInput.value = '';
      bearerStatus.textContent = 'Cleared';
      bearerStatus.className = 'opt-save-status';
      setTimeout(() => {
        bearerStatus.textContent = '';
      }, 1500);
    });

    page.appendChild(bearerSection);
  }

  const schedules = buildSchedulesSection();
  shortcutsSection = createShortcutsSection(browserShortcutsDependencies(schedules));
  page.appendChild(shortcutsSection.element);
  const stopWatchingShortcuts = watchSyncHostSession(() => shortcutsSection?.accountChanged());
  window.addEventListener('pagehide', stopWatchingShortcuts, { once: true });

  const helpSection = el('section', { class: 'opt-section', id: 'opt-help' });
  const helpHeader = el('div', { class: 'opt-section-header' });
  helpHeader.appendChild(el('h2', { class: 'opt-section-title' }, 'Help'));
  helpSection.appendChild(helpHeader);

  const HELP_LINKS: Array<{ label: string; hint: string; path: string; cta: string }> = [
    {
      label: 'Help center',
      hint: 'Answers to the questions people ask most.',
      path: '/help',
      cta: 'Open help center',
    },
    {
      label: 'Documentation',
      hint: 'Guides for every surface, including this extension.',
      path: '/docs',
      cta: 'Open documentation',
    },
    {
      label: 'Contact support',
      hint: 'Reach a person about your account.',
      path: '/support',
      cta: 'Open support',
    },
  ];

  for (const link of HELP_LINKS) {
    const row = el('div', { class: 'opt-row' });
    const left = el('div');
    left.appendChild(el('div', { class: 'opt-row-label' }, link.label));
    left.appendChild(el('div', { class: 'opt-row-hint' }, link.hint));
    row.appendChild(left);
    row.appendChild(
      el(
        'a',
        {
          class: 'opt-link',
          href: agiWebUrl(`${link.path}?from=chrome-extension`),
          target: '_blank',
          rel: 'noreferrer noopener',
        },
        link.cta,
      ),
    );
    helpSection.appendChild(row);
  }
  helpSection.appendChild(createReportSection().element);

  const diagnosticsRow = el('div', { class: 'opt-row' });
  const diagnosticsLeft = el('div');
  diagnosticsLeft.appendChild(el('div', { class: 'opt-row-label' }, 'Export diagnostics'));
  diagnosticsLeft.appendChild(
    el(
      'div',
      { class: 'opt-row-hint' },
      'Saves a redacted bundle to attach to a support request. The server redacts it before you get the file.',
    ),
  );
  diagnosticsRow.appendChild(diagnosticsLeft);
  const diagnosticsStatus = el('div', { class: 'opt-row-hint', role: 'status' }, '');
  const diagnosticsBtn = el(
    'button',
    { class: 'opt-link', type: 'button' },
    'Export',
  ) as HTMLButtonElement;
  diagnosticsBtn.addEventListener('click', () => {
    diagnosticsBtn.disabled = true;
    diagnosticsStatus.textContent = 'Preparing…';
    void (async () => {
      try {
        const token = await getAuthToken();
        if (!token) {
          diagnosticsStatus.textContent = 'Sign in first, the bundle is redacted on the server.';
          return;
        }
        const result = await exportExtensionDiagnostics(token);
        const url = URL.createObjectURL(
          new Blob([JSON.stringify(result.diagnostics, null, 2)], { type: 'application/json' }),
        );
        const anchor = el('a', { href: url, download: result.filename });
        anchor.click();
        URL.revokeObjectURL(url);
        diagnosticsStatus.textContent = result.summary;
      } catch (cause) {
        diagnosticsStatus.textContent =
          cause instanceof TypeError
            ? 'No diagnostics file was saved. Check your connection and export again.'
            : cause instanceof Error
              ? cause.message
              : 'Diagnostics export failed.';
      } finally {
        diagnosticsBtn.disabled = false;
      }
    })();
  });
  diagnosticsRow.appendChild(diagnosticsBtn);
  helpSection.appendChild(diagnosticsRow);
  helpSection.appendChild(diagnosticsStatus);

  page.appendChild(helpSection);

  const ver = chrome.runtime.getManifest().version;
  page.appendChild(
    el('p', { class: 'opt-version' }, `${chrome.runtime.getManifest().name} v${ver}`),
  );

  markSections(page);
  markRows(page);
  shell.appendChild(sidebar);
  shell.appendChild(page);
  document.body.appendChild(shell);

  const hashTarget = (): string | null => {
    const target = location.hash.slice(1);
    return navItems.some((item) => item.target === target) ? target : null;
  };
  showSettingsSection(hashTarget() ?? navItems[0]!.target, false);
  window.addEventListener('hashchange', () => {
    const target = hashTarget();
    if (target) showSettingsSection(target);
  });
  void takeScheduleDraft()
    .then((draft) => {
      if (!draft) return;
      showSettingsSection('opt-shortcuts');
      schedules.openWithDraft(draft);
    })
    .catch((error) => console.warn('[Options] schedule draft failed:', error));
  void beginOptionsAccountRefresh(
    getAuthToken,
    ({ signedIn, unavailable, loading }) => renderAccountRow(signedIn, unavailable, loading),
    () => console.warn('[Options] AGI account status is temporarily unavailable'),
  );
}

buildPage();

optionsScriptLoaded = true;
