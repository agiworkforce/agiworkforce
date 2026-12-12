import {
  agiCornerCssVars,
  agiMotionCssVars,
  agiTypography,
  cssVarsToString,
} from '@agiworkforce/design-tokens';
import { getExtensionTokensCssAuto } from '../../tokens';
import { welcomeFontFaces } from './welcome-fonts';

export function welcomeStyles(): string {
  return `
    ${welcomeFontFaces()}
    ${getExtensionTokensCssAuto()}
    :root {
      ${cssVarsToString(agiCornerCssVars)}
      ${cssVarsToString(agiMotionCssVars)}
      --wl-sans: ${agiTypography.sans};
      --wl-display: ${agiTypography.display};
      --wl-mono: ${agiTypography.mono};
      --wl-ease: cubic-bezier(0.22, 1, 0.36, 1);
      --wl-touch: 44px;
    }
    html, body { overflow-x: clip; }
    body {
      margin: 0;
      font-family: var(--wl-sans);
      font-size: 15px;
      line-height: 1.6;
      color: var(--agi-ext-text);
      background: var(--agi-ext-bg);
      -webkit-font-smoothing: antialiased;
    }
    .wl-page {
      box-sizing: border-box;
      width: min(100% - 48px, 1216px);
      margin-inline: auto;
      padding-block: 64px 96px;
    }
    .wl-page [hidden] { display: none !important; }
    .wl-page :focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }
    .wl-page p { margin: 0; }

    .wl-hero { display: grid; gap: 48px; align-items: start; }

    .wl-brand { display: flex; align-items: center; gap: 8px; }
    .wl-brand img { display: block; width: 24px; height: 24px; }
    .wl-wordmark { font-size: 15px; font-weight: 500; line-height: 24px; }
    .wl-title {
      margin: 48px 0 0;
      font-family: var(--wl-display);
      font-size: 52px;
      font-weight: 400;
      line-height: 1.05;
      letter-spacing: -0.02em;
      text-wrap: balance;
      overflow-wrap: break-word;
      min-width: 0;
    }
    .wl-lead {
      max-width: 34rem;
      margin-top: 16px !important;
      font-size: 18px;
      line-height: 28px;
      color: var(--agi-ext-text-muted);
      text-wrap: pretty;
    }
    .wl-open-with,
    .wl-shortcut {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 14px;
      line-height: 20px;
      color: var(--agi-ext-text-muted);
    }
    .wl-open-with { margin-top: 20px !important; }
    .wl-keys { display: inline-flex; gap: 4px; }
    .wl-keys kbd {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 24px;
      height: 24px;
      padding: 0 4px;
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border-control);
      border-bottom-width: 2px;
      border-radius: var(--corner-control);
      background: var(--agi-ext-surface);
      color: var(--agi-ext-text);
      font-family: var(--wl-sans);
      font-size: 13px;
      font-weight: 500;
      line-height: 1;
    }

    .wl-setup { margin-top: 48px; }
    .wl-setup-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 16px;
      padding-bottom: 12px;
    }
    .wl-setup-title { margin: 0; font-size: 15px; font-weight: 500; line-height: 24px; }
    .wl-progress {
      font-size: 14px;
      line-height: 20px;
      color: var(--agi-ext-text-muted);
      font-variant-numeric: tabular-nums;
    }
    .wl-steps { margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--agi-ext-border); }
    .wl-step { border-bottom: 1px solid var(--agi-ext-border); }
    .wl-step h3 { margin: 0; font: inherit; }
    .wl-step-head {
      display: grid;
      grid-template-columns: 24px minmax(0, 1fr) 16px;
      align-items: center;
      gap: 12px;
      width: 100%;
      min-height: 56px;
      padding: 12px 0;
      border: 0;
      background: transparent;
      color: var(--agi-ext-text);
      font: inherit;
      text-align: start;
      cursor: pointer;
    }
    .wl-step-marker {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 24px;
      height: 24px;
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border-strong);
      border-radius: var(--corner-pill);
      color: var(--agi-ext-text-muted);
      font-family: var(--wl-mono);
      font-size: 12px;
      line-height: 1;
    }
    .wl-step-check { display: none; }
    .wl-step[data-state='current'] .wl-step-marker { border-color: var(--agi-ext-text); color: var(--agi-ext-text); }
    .wl-step[data-state='done'] .wl-step-marker {
      border-color: var(--agi-ext-primary);
      background: var(--agi-ext-primary);
      color: var(--agi-ext-on-primary);
    }
    .wl-step[data-state='done'] .wl-step-number { display: none; }
    .wl-step[data-state='done'] .wl-step-check { display: inline-flex; }
    .wl-step-text { display: grid; min-width: 0; }
    .wl-step-title { font-size: 15px; font-weight: 500; line-height: 24px; }
    .wl-step[data-state='todo'] .wl-step-title { color: var(--agi-ext-text-muted); }
    .wl-step-done { font-size: 14px; line-height: 20px; color: var(--agi-ext-text-muted); overflow-wrap: anywhere; }
    .wl-step-done:empty { display: none; }
    .wl-step-chevron { display: inline-flex; color: var(--agi-ext-text-muted); transition: transform var(--duration-quick) var(--wl-ease); }
    .wl-step-head[aria-expanded='true'] .wl-step-chevron { transform: rotate(180deg); }
    .wl-step-body { padding: 0 0 24px 36px; }
    .wl-step-copy { max-width: 46ch; color: var(--agi-ext-text-muted); text-wrap: pretty; }
    .wl-benefits { margin: 12px 0 0; padding-inline-start: 18px; color: var(--agi-ext-text-muted); font-size: 14px; line-height: 22px; }
    .wl-benefits li::marker { color: var(--agi-ext-border-strong); }
    .wl-step-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px 16px; margin-top: 16px; }

    .wl-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: var(--wl-touch);
      padding: 0 20px;
      border: 1px solid transparent;
      border-radius: var(--corner-field);
      font: inherit;
      font-size: 15px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color var(--duration-quick) var(--wl-ease),
        border-color var(--duration-quick) var(--wl-ease),
        transform var(--duration-quick) var(--wl-ease);
    }
    .wl-action-primary { background: var(--agi-ext-primary); color: var(--agi-ext-on-primary); }
    .wl-action-secondary { background: transparent; color: var(--agi-ext-text); border-color: var(--agi-ext-border-control); }
    @media (hover: hover) and (pointer: fine) {
      .wl-action-primary:hover { background: var(--agi-ext-primary-hover); }
      .wl-action-secondary:hover { background: var(--agi-ext-hover); }
      .wl-step-head:hover .wl-step-title { color: var(--agi-ext-text); }
    }
    .wl-action:not(:disabled):active { transform: scale(0.98); }
    .wl-page button:disabled { cursor: not-allowed; opacity: 0.6; }
    .wl-status { font-size: 14px; line-height: 20px; color: var(--agi-ext-text-muted); }
    .wl-status:not(:empty) { margin-top: 12px !important; }

    .wl-toolbar { width: min(100%, 288px); margin-top: 16px; }
    .wl-tb-bar {
      display: flex;
      justify-content: flex-end;
      gap: 4px;
      padding: 4px;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-menu);
      background: var(--agi-ext-surface);
    }
    .wl-tb-button, .wl-tb-pin {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      border-radius: var(--corner-pill);
      color: var(--agi-ext-text-muted);
    }
    .wl-tb-button { width: 32px; height: 32px; }
    .wl-tb-pin { width: 24px; height: 24px; }
    .wl-toolbar .is-target { color: var(--agi-ext-text); box-shadow: 0 0 0 2px var(--agi-ext-accent); }
    .wl-tb-menu {
      width: min(100%, 240px);
      margin: 8px 0 0 auto;
      padding: 8px;
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-surface);
      background: var(--agi-ext-surface);
    }
    .wl-tb-menu-title { padding: 0 4px 4px; font-size: 12px; line-height: 16px; color: var(--agi-ext-text-muted); }
    .wl-tb-row {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 32px;
      padding: 0 4px;
      border-radius: var(--corner-compact);
      background: var(--agi-ext-hover);
    }
    .wl-tb-row img { width: 16px; height: 16px; }
    .wl-tb-name { flex: 1; min-width: 0; font-size: 14px; line-height: 20px; }

    .wl-more-title { margin-top: 24px !important; font-size: 14px; font-weight: 500; line-height: 20px; }
    .wl-more { margin: 8px 0 0; padding: 0; list-style: none; }
    .wl-more-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: var(--wl-touch);
      border-top: 1px solid var(--agi-ext-border);
    }
    .wl-more-text { min-width: 0; font-size: 14px; line-height: 20px; color: var(--agi-ext-text-muted); }
    .wl-copy {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: var(--wl-touch);
      height: var(--wl-touch);
      border: 0;
      border-radius: var(--corner-field);
      background: transparent;
      color: var(--agi-ext-text-muted);
      cursor: pointer;
      transition: color var(--duration-quick) var(--wl-ease), background-color var(--duration-quick) var(--wl-ease);
    }
    @media (hover: hover) and (pointer: fine) {
      .wl-copy:hover { color: var(--agi-ext-text); background: var(--agi-ext-hover); }
      .wl-more-row:hover .wl-more-text { color: var(--agi-ext-text); }
    }

    .wl-moment { margin: 0; min-width: 0; }
    .wl-moment-stage {
      display: grid;
      gap: 16px;
      padding: 24px;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-overlay);
      background: var(--agi-ext-surface);
    }
    .wl-page-sheet {
      display: flex;
      flex-direction: column;
      min-width: 0;
      padding: 28px 24px 24px;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-surface);
      background: var(--agi-ext-bg);
    }
    .wl-page-host {
      font-family: var(--wl-mono);
      font-size: 12px;
      line-height: 16px;
      color: var(--agi-ext-text-muted);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .wl-page-title {
      margin-top: 12px !important;
      font-family: var(--wl-display);
      font-size: 32px;
      font-weight: 400;
      line-height: 1.15;
      letter-spacing: -0.01em;
      overflow-wrap: break-word;
      display: -webkit-box;
      -webkit-line-clamp: 4;
      -webkit-box-orient: vertical;
      overflow: hidden;
    }
    .wl-page-rule { height: 1px; margin: 24px 0 12px; background: var(--agi-ext-border); }
    .wl-page-caption { font-size: 14px; line-height: 20px; color: var(--agi-ext-text-muted); }
    .wl-panel {
      display: flex;
      flex-direction: column;
      min-width: 0;
      min-height: 320px;
      border: 1px solid var(--agi-ext-border-strong);
      border-radius: var(--corner-panel);
      background: var(--agi-ext-bg);
      box-shadow: var(--agi-ext-elevation-2);
    }
    .wl-panel-head {
      display: flex;
      align-items: center;
      gap: 8px;
      min-height: 44px;
      padding: 0 12px;
      border-bottom: 1px solid var(--agi-ext-border);
    }
    .wl-panel-head img { width: 16px; height: 16px; }
    .wl-panel-name { font-size: 14px; font-weight: 500; line-height: 20px; }
    .wl-panel-model {
      margin-inline-start: auto;
      padding: 2px 8px;
      border: 1px solid var(--agi-ext-border-control);
      border-radius: var(--corner-compact);
      font-size: 12px;
      line-height: 16px;
      color: var(--agi-ext-text-muted);
    }
    .wl-panel-body { flex: 1; padding: 16px 12px; }
    .wl-panel-hint { font-size: 14px; line-height: 20px; color: var(--agi-ext-text-muted); }
    .wl-composer {
      margin: 0 8px 8px;
      padding: 8px;
      border: 1px solid var(--agi-ext-border-control);
      border-radius: var(--corner-field);
      background: var(--agi-ext-surface);
    }
    .wl-chip {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      max-width: 100%;
      box-sizing: border-box;
      padding: 2px 8px;
      border: 1px solid var(--agi-ext-accent);
      border-radius: var(--corner-compact);
      font-size: 12px;
      line-height: 18px;
      color: var(--agi-ext-text);
    }
    .wl-chip-dot { flex: none; width: 6px; height: 6px; border-radius: var(--corner-pill); background: var(--agi-ext-accent); }
    .wl-chip-title { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
    .wl-composer-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 8px; }
    .wl-composer-text { font-size: 14px; line-height: 20px; }
    .wl-composer-send {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: var(--corner-pill);
      background: var(--agi-ext-primary);
      color: var(--agi-ext-on-primary);
    }
    .wl-moment-caption { margin-top: 12px; font-size: 14px; line-height: 20px; color: var(--agi-ext-text-muted); }

    .wl-safety { display: grid; gap: 32px; margin-top: 96px; padding-top: 48px; border-top: 1px solid var(--agi-ext-border); }
    .wl-safety-title {
      margin: 0;
      font-family: var(--wl-display);
      font-size: 32px;
      font-weight: 400;
      line-height: 1.15;
      letter-spacing: -0.01em;
    }
    .wl-safety-lead { max-width: 34ch; margin-top: 12px !important; color: var(--agi-ext-text-muted); text-wrap: pretty; }
    .wl-habits { margin: 0; padding: 0; list-style: none; counter-reset: habit; }
    .wl-habit {
      display: grid;
      grid-template-columns: 32px minmax(0, 1fr);
      column-gap: 12px;
      padding: 16px 0;
      border-top: 1px solid var(--agi-ext-border);
      counter-increment: habit;
    }
    .wl-habit::before {
      content: counter(habit, decimal-leading-zero);
      grid-row: span 2;
      font-family: var(--wl-mono);
      font-size: 12px;
      line-height: 24px;
      color: var(--agi-ext-text-muted);
    }
    .wl-habit-title { font-size: 15px; font-weight: 500; line-height: 24px; }
    .wl-habit-body { margin-top: 4px !important; font-size: 14px; line-height: 20px; color: var(--agi-ext-text-muted); text-wrap: pretty; }
    .wl-disclosures { margin-top: 24px; border-top: 1px solid var(--agi-ext-border); }
    .wl-section + .wl-section, .wl-details { border-top: 1px solid var(--agi-ext-border); }
    .wl-page summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: var(--wl-touch);
      list-style: none;
      cursor: pointer;
      border-radius: var(--corner-control);
      font-size: 14px;
      color: var(--agi-ext-text-muted);
    }
    .wl-details > summary { color: var(--agi-ext-text); }
    .wl-page summary::-webkit-details-marker { display: none; }
    .wl-page summary > .agi-icon { color: var(--agi-ext-text-muted); transition: transform var(--duration-quick) var(--wl-ease); }
    .wl-page details[open] > summary > .agi-icon { transform: rotate(180deg); }
    @media (hover: hover) and (pointer: fine) {
      .wl-page summary:hover > span { color: var(--agi-ext-text); }
    }
    .wl-disclosure-body { padding: 4px 0 16px; font-size: 14px; line-height: 20px; }
    .wl-disclosure-body h3 { margin: 0; font-size: 14px; font-weight: 500; }
    .wl-disclosure-body h3:not(:first-child) { margin-top: 16px; }
    .wl-disclosure-body p { max-width: 64ch; color: var(--agi-ext-text-muted); }
    .wl-disclosure-body .wl-warning { margin-bottom: 12px; }
    .wl-list { margin: 8px 0 0; padding-inline-start: 20px; color: var(--agi-ext-text-muted); }
    .wl-list li + li { margin-top: 4px; }
    .wl-privacy-link { margin-top: 16px !important; font-size: 14px; line-height: 20px; }
    .wl-page a { color: var(--agi-ext-accent-text); text-decoration: underline; text-underline-offset: 0.18em; }

    @keyframes wl-rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
    .wl-moment { animation: wl-rise 420ms var(--wl-ease) both; }

    @media (min-width: 640px) {
      .wl-moment-stage { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); padding: 32px; gap: 20px; }
    }
    @media (min-width: 1024px) {
      .wl-hero { grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 64px; }
      .wl-moment { position: sticky; top: 32px; margin-top: 72px; }
      .wl-safety { grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 64px; }
    }
    @media (max-width: 639px) {
      .wl-page { padding-block: 40px 64px; }
      .wl-title { margin-top: 32px; font-size: 38px; }
      .wl-lead { font-size: 16px; line-height: 24px; }
      .wl-step-body { padding-inline-start: 0; }
      .wl-panel { min-height: 240px; }
      .wl-page-title { font-size: 24px; }
    }
    @media (prefers-reduced-motion: reduce) {
      .wl-moment { animation: none; }
      .wl-action, .wl-copy, .wl-step-chevron, .wl-page summary > .agi-icon { transition: none; }
    }
    @media (forced-colors: active) {
      .wl-action-primary, .wl-composer-send { border: 1px solid ButtonText; }
      .wl-step[data-state='done'] .wl-step-marker { forced-color-adjust: none; background: Highlight; color: HighlightText; }
      .wl-toolbar .is-target, .wl-chip { outline: 2px solid Highlight; }
    }
  `;
}
