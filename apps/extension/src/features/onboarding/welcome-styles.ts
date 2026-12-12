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
      width: min(100% - 3rem, 40rem);
      margin-inline: auto;
      padding-block: clamp(3rem, 8vh, 5rem) 4rem;
    }
    .wl-page [hidden] { display: none; }
    .wl-page :focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 2px; }
    .wl-sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }

    .wl-brand { display: flex; align-items: center; gap: .5rem; margin-bottom: 3rem; }
    .wl-brand img { display: block; flex: none; width: 28px; height: 28px; }
    .wl-wordmark { font-size: 1rem; font-weight: 600; line-height: 1.5; }
    .wl-title {
      margin: 0;
      font-size: 2rem;
      font-weight: 600;
      line-height: 1.25;
      text-wrap: balance;
      letter-spacing: 0;
      overflow-wrap: break-word;
      min-width: 0;
    }
    .wl-lead { margin: .5rem 0 0; color: var(--agi-ext-text-muted); text-wrap: pretty; }

    .wl-setup { margin-top: 2.5rem; }
    .wl-progress {
      margin: 0 0 .75rem;
      font-size: .875rem;
      line-height: 1.43;
      color: var(--agi-ext-text-muted);
      font-variant-numeric: tabular-nums;
    }
    .wl-steps {
      margin: 0;
      padding: 0;
      list-style: none;
      background: var(--agi-ext-surface);
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-panel);
    }
    .wl-step {
      display: grid;
      grid-template-columns: var(--wl-marker) minmax(0, 1fr);
      gap: 1rem;
      padding: 1.25rem 1.5rem;
    }
    .wl-step + .wl-step { border-top: 1px solid var(--agi-ext-border); }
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
    .wl-step[data-state='current'] .wl-step-marker {
      border-color: var(--agi-ext-text);
      color: var(--agi-ext-text);
    }
    .wl-step[data-state='done'] .wl-step-marker {
      border-color: var(--agi-ext-primary);
      background: var(--agi-ext-primary);
      color: var(--agi-ext-on-primary);
    }
    .wl-step[data-state='done'] .wl-step-number { display: none; }
    .wl-step[data-state='done'] .wl-step-check { display: inline-flex; }
    .wl-step-body { min-width: 0; }
    .wl-step-title {
      margin: 0;
      font-size: 1rem;
      font-weight: 600;
      line-height: 1.75;
    }
    .wl-step[data-state='todo'] .wl-step-title { color: var(--agi-ext-text-muted); }
    .wl-step-done {
      display: none;
      margin: 0;
      font-size: .875rem;
      line-height: 1.43;
      color: var(--agi-ext-text-muted);
    }
    .wl-step[data-state='done'] .wl-step-done { display: block; }
    .wl-step-hint {
      margin: .25rem 0 0;
      font-size: .875rem;
      line-height: 1.43;
      color: var(--agi-ext-text-muted);
    }
    .wl-step-actions {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: .5rem 1rem;
      margin-top: 1rem;
    }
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

    .wl-pin-steps {
      display: grid;
      gap: .5rem;
      margin: .75rem 0 0;
      padding: 0;
      list-style: none;
      font-size: .875rem;
      line-height: 1.43;
      color: var(--agi-ext-text-muted);
    }
    .wl-pin-steps li { display: flex; align-items: center; gap: .75rem; }
    .wl-glyph {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-control);
      background: var(--agi-ext-bg);
      color: var(--agi-ext-text);
    }

    .wl-prompt {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .5rem;
      min-height: 52px;
      margin-top: .75rem;
      padding: .25rem .25rem .25rem 1rem;
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-field);
      background: var(--agi-ext-bg);
    }
    .wl-prompt-text { margin: 0; min-width: 0; font-size: .9375rem; line-height: 1.6; }

    .wl-action, .wl-copy {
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
    .wl-copy {
      flex: none;
      padding: 0 .75rem;
      font-size: .875rem;
      color: var(--agi-ext-text-muted);
      background: transparent;
    }
    @media (hover: hover) and (pointer: fine) {
      .wl-action-secondary:hover, .wl-copy:hover { background: var(--agi-ext-hover); }
      .wl-copy:hover { color: var(--agi-ext-text); }
    }
    .wl-action:not(:disabled):active, .wl-copy:not(:disabled):active { transform: scale(.96); }
    .wl-page button:disabled { cursor: progress; opacity: .7; }
    .wl-status { margin: 0; font-size: .875rem; line-height: 1.43; color: var(--agi-ext-text-muted); }
    .wl-status:not(:empty) { margin-top: .5rem; }

    .wl-disclosures { margin-top: 2rem; }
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
    .wl-page a { color: var(--agi-ext-accent-text); text-decoration: underline; text-underline-offset: .18em; }

    .wl-preview { display: none; }
    @media (min-width: 64rem) {
      .wl-page {
        display: grid;
        grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
        column-gap: clamp(3rem, 6vw, 6rem);
        align-items: start;
        width: min(100% - 4rem, 72rem);
      }
      .wl-brand { grid-column: 1 / -1; }
      .wl-preview {
        position: sticky;
        top: 2.5rem;
        display: flex;
        flex-direction: column;
        justify-self: end;
        box-sizing: border-box;
        width: min(100%, 25rem);
        height: 40rem;
        margin: 0;
        overflow: hidden;
        background: var(--agi-ext-bg);
        border: 1px solid var(--agi-ext-border);
        border-radius: var(--corner-panel);
        box-shadow: var(--agi-ext-elevation-3);
        font-size: .9375rem;
        line-height: 1.6;
      }
    }
    .wl-pv-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .5rem;
      min-height: 48px;
      padding: 0 .75rem 0 1rem;
      border-bottom: 1px solid var(--agi-ext-border);
    }
    .wl-pv-title {
      min-width: 0;
      overflow: hidden;
      font-size: .875rem;
      font-weight: 500;
      line-height: 1.43;
      white-space: nowrap;
      text-overflow: ellipsis;
    }
    .wl-pv-tools { display: flex; flex: none; gap: .75rem; color: var(--agi-ext-text-muted); }
    .wl-pv-messages {
      display: flex;
      flex: 1;
      flex-direction: column;
      gap: 1.25rem;
      min-height: 0;
      padding: 1.25rem 1rem;
      overflow: hidden;
    }
    .wl-pv-turn { display: flex; flex-direction: column; align-items: flex-end; gap: .5rem; }
    .wl-pv-chip {
      display: inline-flex;
      align-items: center;
      gap: .5rem;
      max-width: 75%;
      padding: .25rem .5rem;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-field);
      color: var(--agi-ext-text-muted);
      font-size: .875rem;
      line-height: 1.43;
    }
    .wl-pv-user {
      max-width: 75%;
      margin: 0;
      padding: .5rem .75rem;
      background: var(--agi-ext-overlay);
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-panel);
    }
    .wl-pv-reply p { margin: 0; }
    .wl-pv-reply ul { margin: .5rem 0 0; padding-inline-start: 1.25rem; }
    .wl-pv-reply li + li { margin-top: .25rem; }
    .wl-pv-composer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .5rem;
      min-height: 52px;
      margin: 0 .75rem .75rem;
      padding: .5rem .5rem .5rem 1rem;
      box-sizing: border-box;
      border: 1px solid var(--agi-ext-border-control);
      border-radius: var(--corner-panel);
      background: var(--agi-ext-surface);
      color: var(--agi-ext-text-placeholder);
    }
    .wl-pv-send {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: 32px;
      height: 32px;
      border-radius: var(--corner-pill);
      background: var(--agi-ext-hover);
      color: var(--agi-ext-text-muted);
    }

    @media (max-width: 30rem) {
      .wl-step { padding: 1rem; gap: .75rem; }
      .wl-prompt { flex-wrap: wrap; padding-block: .5rem; }
    }
    @media (prefers-reduced-motion: reduce) {
      .wl-action, .wl-copy, .wl-page summary > .agi-icon { transition: none; }
    }
    @media (forced-colors: active) {
      .wl-action-primary { border-color: ButtonText; }
      .wl-step[data-state='done'] .wl-step-marker { forced-color-adjust: none; background: Highlight; color: HighlightText; }
    }
  `;
}
