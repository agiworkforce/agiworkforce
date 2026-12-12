import {
  agiCornerCssVars,
  agiMotionCssVars,
  agiTypography,
  cssVarsToString,
} from '@agiworkforce/design-tokens';
import { getExtensionTokensCssAuto } from '../../tokens';

export function welcomeStyles(): string {
  return `
    ${getExtensionTokensCssAuto()}
    :root {
      ${cssVarsToString(agiCornerCssVars)}
      ${cssVarsToString(agiMotionCssVars)}
      --wl-font-sans: ${agiTypography.sans};
      --wl-touch-target: 44px;
      --wl-marker: 28px;
    }
    html, body { overflow-x: clip; }
    body {
      margin: 0;
      font-family: var(--wl-font-sans);
      font-size: 1rem;
      line-height: 1.5;
      color: var(--agi-ext-text);
      background: var(--agi-ext-bg);
      -webkit-font-smoothing: antialiased;
    }
    .wl-page {
      box-sizing: border-box;
      width: min(100% - 3rem, 72rem);
      margin-inline: auto;
      padding-block: clamp(2.5rem, 6vh, 4rem) 4rem;
    }
    .wl-page [hidden] { display: none; }
    .wl-page :focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }

    .wl-brand { display: flex; align-items: center; gap: .5rem; margin-bottom: 2.5rem; }
    .wl-brand img { display: block; flex: none; width: 28px; height: 28px; }
    .wl-wordmark { font-size: 1rem; font-weight: 600; line-height: 1.5; }
    .wl-header { margin-bottom: 2rem; }
    .wl-title {
      margin: 0;
      font-size: 2rem;
      font-weight: 600;
      line-height: 1.25;
      text-wrap: balance;
      overflow-wrap: break-word;
      min-width: 0;
    }
    .wl-lead { max-width: 40rem; margin: .5rem 0 0; color: var(--agi-ext-text-muted); text-wrap: pretty; }

    .wl-flow { display: grid; gap: 1rem; align-items: start; }
    .wl-setup, .wl-stage {
      box-sizing: border-box;
      background: var(--agi-ext-surface);
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-panel);
    }
    .wl-setup { padding: 1.25rem 1rem 1rem; }
    .wl-setup-title { margin: 0 .5rem; font-size: 1rem; font-weight: 600; line-height: 1.5; }
    .wl-progress-track {
      height: 4px;
      margin: .75rem .5rem .5rem;
      overflow: hidden;
      border-radius: var(--corner-pill);
      background: var(--agi-ext-hover);
    }
    .wl-progress-value {
      display: block;
      height: 100%;
      background: var(--agi-ext-primary);
      transform: scaleX(0);
      transform-origin: left center;
      transition: transform var(--duration-moved) var(--curve-standard);
    }
    .wl-progress {
      margin: 0 .5rem;
      font-size: .875rem;
      line-height: 1.43;
      color: var(--agi-ext-text-muted);
      font-variant-numeric: tabular-nums;
    }
    .wl-step-tabs { display: grid; gap: .25rem; margin-top: 1rem; }
    .wl-step-tab {
      display: grid;
      grid-template-columns: var(--wl-marker) minmax(0, 1fr);
      gap: .75rem;
      align-items: start;
      width: 100%;
      min-height: var(--wl-touch-target);
      padding: .5rem;
      border: 1px solid transparent;
      border-radius: var(--corner-field);
      background: transparent;
      color: var(--agi-ext-text);
      font: inherit;
      text-align: start;
      cursor: pointer;
      transition: background-color var(--duration-quick) var(--curve-standard);
    }
    .wl-step-tab[aria-selected='true'] { background: var(--agi-ext-hover); }
    @media (hover: hover) and (pointer: fine) {
      .wl-step-tab:hover { background: var(--agi-ext-hover); }
    }
    .wl-step-marker {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: var(--wl-marker);
      height: var(--wl-marker);
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border-strong);
      border-radius: var(--corner-pill);
      color: var(--agi-ext-text-muted);
      font-size: .875rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .wl-step-check { display: none; }
    .wl-step-tab[data-state='current'] .wl-step-marker { border-color: var(--agi-ext-text); color: var(--agi-ext-text); }
    .wl-step-tab[data-state='done'] .wl-step-marker {
      border-color: var(--agi-ext-primary);
      background: var(--agi-ext-primary);
      color: var(--agi-ext-on-primary);
    }
    .wl-step-tab[data-state='done'] .wl-step-number { display: none; }
    .wl-step-tab[data-state='done'] .wl-step-check { display: inline-flex; }
    .wl-tab-text { display: grid; min-width: 0; }
    .wl-tab-title { font-size: .9375rem; font-weight: 500; line-height: 1.75; }
    .wl-step-tab[data-state='todo'] .wl-tab-title { color: var(--agi-ext-text-muted); }
    .wl-tab-done {
      font-size: .875rem;
      line-height: 1.43;
      color: var(--agi-ext-text-muted);
      overflow-wrap: anywhere;
    }
    .wl-tab-done:empty { display: none; }

    .wl-stage {
      container-type: inline-size;
      display: grid;
      min-height: 30rem;
      padding: clamp(1.5rem, 4vw, 3rem);
    }
    .wl-stage-panel {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      justify-content: center;
      min-width: 0;
    }
    .wl-stage-title { margin: 0; font-size: 1.5rem; font-weight: 600; line-height: 1.33; text-wrap: balance; }
    .wl-stage-copy { max-width: 52ch; margin: .5rem 0 0; color: var(--agi-ext-text-muted); text-wrap: pretty; }
    .wl-stage-done {
      margin: .5rem 0 0;
      color: var(--agi-ext-success-text);
      font-weight: 500;
      overflow-wrap: anywhere;
    }
    .wl-stage-done:empty { display: none; }
    .wl-stage-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: .5rem 1rem;
      margin-top: 1.5rem;
    }

    .wl-toolbar { width: min(100%, 22rem); margin-bottom: 2rem; }
    .wl-tb-bar {
      display: flex;
      justify-content: flex-end;
      gap: .25rem;
      padding: .5rem;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-overlay);
      background: var(--agi-ext-bg);
    }
    .wl-tb-button, .wl-tb-pin, .wl-tb-more {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      border-radius: var(--corner-pill);
      color: var(--agi-ext-text-muted);
    }
    .wl-tb-button { width: 36px; height: 36px; }
    .wl-tb-pin, .wl-tb-more { width: 28px; height: 28px; }
    .wl-toolbar .is-target {
      color: var(--agi-ext-text);
      background: var(--agi-ext-hover);
      box-shadow: 0 0 0 2px var(--agi-ext-accent);
    }
    .wl-tb-menu {
      width: min(100%, 18rem);
      margin: .5rem 0 0 auto;
      padding: .75rem;
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-surface);
      background: var(--agi-ext-overlay);
      box-shadow: var(--agi-ext-elevation-2);
    }
    .wl-tb-menu-title { margin: 0 0 .5rem; padding-inline: .5rem; font-size: .875rem; line-height: 1.43; color: var(--agi-ext-text-muted); }
    .wl-tb-row {
      display: flex;
      align-items: center;
      gap: .75rem;
      min-height: 40px;
      padding: 0 .25rem 0 .5rem;
      border-radius: var(--corner-field);
      background: var(--agi-ext-hover);
    }
    .wl-tb-row img { display: block; flex: none; width: 20px; height: 20px; }
    .wl-tb-name { flex: 1; min-width: 0; font-size: .9375rem; line-height: 1.5; }

    .wl-action {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: .5rem;
      min-height: var(--wl-touch-target);
      padding: 0 1rem;
      border: 1px solid transparent;
      border-radius: var(--corner-control);
      font: inherit;
      font-size: .9375rem;
      font-weight: 600;
      cursor: pointer;
      transition: background-color var(--duration-quick) var(--curve-standard),
        border-color var(--duration-quick) var(--curve-standard),
        transform var(--duration-quick) var(--curve-standard);
    }
    .wl-action-primary { color: var(--agi-ext-on-primary); background: var(--agi-ext-primary); }
    .wl-action-secondary {
      color: var(--agi-ext-text);
      background: transparent;
      border-color: var(--agi-ext-border-control);
    }
    @media (hover: hover) and (pointer: fine) {
      .wl-action-secondary:hover { background: var(--agi-ext-hover); }
    }
    .wl-action:not(:disabled):active { transform: scale(.96); }
    .wl-page button:disabled { cursor: progress; opacity: .7; }
    .wl-status { margin: 0; font-size: .875rem; line-height: 1.43; color: var(--agi-ext-text-muted); }
    .wl-status:not(:empty) { margin-top: .75rem; }

    .wl-shortcut {
      display: inline-flex;
      align-items: center;
      gap: .5rem;
      margin: 0;
      font-size: .875rem;
      line-height: 1.43;
      color: var(--agi-ext-text-muted);
    }
    .wl-keys { display: inline-flex; gap: .25rem; }
    .wl-keys kbd {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 1.75rem;
      height: 1.75rem;
      padding: 0 .25rem;
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border-control);
      border-bottom-width: 2px;
      border-radius: var(--corner-compact);
      background: var(--agi-ext-bg);
      color: var(--agi-ext-text);
      font-family: inherit;
      font-size: .875rem;
      font-weight: 500;
      line-height: 1;
    }

    .wl-stage-try { justify-content: flex-start; }
    .wl-tab-card {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      align-items: center;
      gap: 1rem;
      width: 100%;
      box-sizing: border-box;
      margin-top: 1.5rem;
      padding: 1rem;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-surface);
      background: var(--agi-ext-bg);
    }
    .wl-tab-card-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 40px;
      height: 40px;
      border-radius: var(--corner-field);
      background: var(--agi-ext-hover);
      color: var(--agi-ext-text-muted);
    }
    .wl-tab-card-text { min-width: 0; }
    .wl-tab-card-label { margin: 0; font-size: .875rem; line-height: 1.43; color: var(--agi-ext-text-muted); }
    .wl-tab-card-title {
      margin: 0;
      font-weight: 600;
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .wl-tab-card-host {
      margin: 0;
      font-size: .875rem;
      line-height: 1.43;
      color: var(--agi-ext-text-muted);
      overflow: hidden;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .wl-tab-card-empty {
      max-width: 52ch;
      margin: 1.5rem 0 0;
      padding: 1rem;
      border: 1px dashed var(--agi-ext-border-strong);
      border-radius: var(--corner-surface);
      color: var(--agi-ext-text-muted);
    }
    .wl-more-title { margin: 2rem 0 .5rem; font-size: 1rem; font-weight: 600; line-height: 1.5; }
    .wl-more { display: grid; gap: .25rem; width: 100%; margin: 0; padding: 0; list-style: none; }
    .wl-more-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      min-height: var(--wl-touch-target);
      padding-inline: .75rem .25rem;
      border-radius: var(--corner-field);
    }
    @media (hover: hover) and (pointer: fine) {
      .wl-more-row:hover { background: var(--agi-ext-hover); }
    }
    .wl-more-text { min-width: 0; font-size: .9375rem; line-height: 1.6; }
    .wl-copy {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: var(--wl-touch-target);
      height: var(--wl-touch-target);
      border: 0;
      border-radius: var(--corner-control);
      background: transparent;
      color: var(--agi-ext-text-muted);
      cursor: pointer;
    }
    @media (hover: hover) and (pointer: fine) {
      .wl-copy:hover { color: var(--agi-ext-text); background: var(--agi-ext-surface); }
    }
    .wl-benefits {
      display: grid;
      gap: .75rem;
      width: 100%;
      margin: 2rem 0 0;
      padding: 1.5rem 0 0;
      border-top: 1px solid var(--agi-ext-border);
      list-style: none;
    }
    .wl-benefit { display: flex; align-items: flex-start; gap: .75rem; color: var(--agi-ext-text-muted); }
    .wl-benefit > .agi-icon { margin-top: .125rem; color: var(--agi-ext-text); }
    @media (max-width: 30rem) {
      .wl-tab-card { grid-template-columns: auto minmax(0, 1fr); }
      .wl-tab-card > .wl-action { grid-column: 1 / -1; }
    }

    .wl-safety { margin-top: 4rem; }
    .wl-safety-title { margin: 0; font-size: 1.5rem; font-weight: 600; line-height: 1.33; }
    .wl-safety-lead { max-width: 60ch; margin: .5rem 0 0; color: var(--agi-ext-text-muted); text-wrap: pretty; }
    .wl-habits { display: grid; gap: 1.5rem 2rem; margin: 2rem 0 0; padding: 0; list-style: none; }
    .wl-habit > .agi-icon { color: var(--agi-ext-text-muted); }
    .wl-habit-title { margin: .75rem 0 .25rem; font-size: 1rem; font-weight: 600; line-height: 1.5; }
    .wl-habit-body { margin: 0; font-size: .875rem; line-height: 1.43; color: var(--agi-ext-text-muted); text-wrap: pretty; }
    .wl-disclosures { margin-top: 2.5rem; border-top: 1px solid var(--agi-ext-border); }
    .wl-section + .wl-section, .wl-details { border-top: 1px solid var(--agi-ext-border); }
    .wl-page summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .75rem;
      min-height: var(--wl-touch-target);
      list-style: none;
      cursor: pointer;
      border-radius: var(--corner-control);
    }
    .wl-page summary::-webkit-details-marker { display: none; }
    .wl-page summary > .agi-icon {
      color: var(--agi-ext-text-muted);
      transition: transform var(--duration-quick) var(--curve-standard);
    }
    .wl-page details[open] > summary > .agi-icon { transform: rotate(180deg); }
    .wl-section > summary { font-size: .875rem; color: var(--agi-ext-text-muted); }
    .wl-details > summary { font-size: .875rem; color: var(--agi-ext-text); }
    @media (hover: hover) and (pointer: fine) {
      .wl-page summary:hover > span { color: var(--agi-ext-text); text-decoration: underline; text-underline-offset: .2em; }
    }
    .wl-disclosure-body { padding: .25rem 0 1rem; font-size: .875rem; line-height: 1.43; }
    .wl-disclosure-body h3 { margin: 0; font-size: .875rem; font-weight: 600; }
    .wl-disclosure-body h3:not(:first-child) { margin-top: 1rem; }
    .wl-disclosure-body p { max-width: 64ch; margin: 0; color: var(--agi-ext-text-muted); }
    .wl-disclosure-body .wl-warning { margin-bottom: .75rem; }
    .wl-list { margin: .5rem 0 0; padding-inline-start: 1.25rem; color: var(--agi-ext-text-muted); }
    .wl-list li + li { margin-top: .25rem; }
    .wl-privacy-link { margin: 1rem 0 0; font-size: .875rem; line-height: 1.43; }
    .wl-page a { color: var(--agi-ext-accent-text); text-decoration: underline; text-underline-offset: .18em; }

    @media (min-width: 40rem) {
      .wl-habits { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
    @media (min-width: 64rem) {
      .wl-flow { grid-template-columns: minmax(0, 4fr) minmax(0, 8fr); gap: 1.5rem; }
      .wl-setup { position: sticky; top: 1.5rem; }
      .wl-habits { grid-template-columns: repeat(4, minmax(0, 1fr)); }
    }
    @media (max-width: 30rem) {
      .wl-stage { min-height: 0; }
    }
    @media (prefers-reduced-motion: reduce) {
      .wl-action, .wl-step-tab, .wl-progress-value, .wl-page summary > .agi-icon { transition: none; }
    }
    @media (forced-colors: active) {
      .wl-action-primary { border-color: ButtonText; }
      .wl-progress-value { background: Highlight; }
      .wl-step-tab[aria-selected='true'] { border-color: Highlight; }
      .wl-step-tab[data-state='done'] .wl-step-marker { forced-color-adjust: none; background: Highlight; color: HighlightText; }
      .wl-toolbar .is-target { outline: 2px solid Highlight; }
    }
  `;
}
