import { agiCornerCssVars, cssVarsToString } from '@agiworkforce/design-tokens';
import { getExtensionTokensCssAuto } from '../../tokens';

export function welcomeStyles(): string {
  return `
    ${getExtensionTokensCssAuto()}
    :root { ${cssVarsToString(agiCornerCssVars)} }
    body {
      margin: 0;
      font: 1rem/1.55 system-ui, sans-serif;
      color: var(--agi-ext-text);
      background: var(--agi-ext-bg);
    }
    .wl-page {
      --wl-touch-target: 44px;
      width: min(100% - clamp(2rem, 6vw, 7rem), 80rem);
      margin-inline: auto;
      padding-bottom: 3rem;
    }
    .wl-page [hidden] { display: none; }
    .wl-page :focus-visible { outline: 2px solid var(--agi-ext-focus); outline-offset: 4px; }
    .wl-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding-block: 1rem;
      border-bottom: 1px solid var(--agi-ext-border);
    }
    .wl-settings, .wl-action, .wl-copy {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: .5rem;
      min-height: var(--wl-touch-target);
      padding: .5rem .875rem;
      border-radius: var(--corner-control);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .wl-settings, .wl-action-secondary, .wl-copy {
      background: transparent;
      color: var(--agi-ext-text);
      border: 1px solid transparent;
    }
    .wl-settings:hover, .wl-action-secondary:hover, .wl-copy:hover { background: var(--agi-ext-hover); }
    .wl-copy { flex: none; font-size: .875rem; }
    .wl-action-primary {
      color: var(--agi-ext-on-primary);
      background: var(--agi-ext-primary);
      border: 1px solid transparent;
    }
    .wl-action-primary:hover { background: var(--agi-ext-primary-hover); }
    .wl-page button:disabled { cursor: wait; opacity: .7; }
    .wl-setup {
      display: grid;
      gap: clamp(1.25rem, 3vw, 2rem);
      padding-block: clamp(2rem, 4vw, 3.5rem);
    }
    .wl-header { align-self: center; }
    .wl-title {
      max-width: 16ch;
      margin: 0;
      font-size: clamp(2.15rem, 4vw, 3.25rem);
      font-weight: 650;
      letter-spacing: -.035em;
      line-height: 1.08;
      text-wrap: balance;
    }
    .wl-lead { max-width: 49ch; margin: .875rem 0 1.25rem; color: var(--agi-ext-text-muted); }
    .wl-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
    .wl-status { margin: 0; color: var(--agi-ext-text-muted); }
    .wl-status:not(:empty) { margin-top: .625rem; }
    .wl-settings-status { text-align: end; }
    .wl-first-steps { display: grid; gap: 1.75rem; }
    .wl-example h2, .wl-pin h2, .wl-disclosure-body h2 { margin: 0; font-size: 1rem; font-weight: 650; }
    .wl-guide-copy { margin: .375rem 0 .625rem; color: var(--agi-ext-text-muted); }
    .wl-example-prompt {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: .25rem .75rem;
      padding: .375rem .5rem .375rem .875rem;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-field);
      background: var(--agi-ext-surface);
    }
    .wl-preview { min-width: 0; margin: 0; }
    .wl-preview > img {
      display: block;
      width: 100%;
      height: auto;
      border: 1px solid var(--agi-ext-border);
      border-radius: var(--corner-panel);
    }
    .wl-preview figcaption { margin-top: .625rem; color: var(--agi-ext-text-muted); font-size: .875rem; }
    .wl-guide {
      display: grid;
      grid-template-columns: minmax(0, .9fr) minmax(0, 1.35fr);
      gap: clamp(1.5rem, 4vw, 4rem);
      align-items: start;
      padding-top: 1.375rem;
      border-top: 1px solid var(--agi-ext-border);
    }
    .wl-list {
      margin: .625rem 0 0;
      padding-inline-start: 1.2rem;
      list-style: disc;
      color: var(--agi-ext-text-muted);
    }
    ol.wl-list { list-style: decimal; }
    .wl-list li + li { margin-top: .375rem; }
    .wl-pin-status { display: flex; align-items: center; gap: .5rem; margin: .625rem 0 0; }
    .wl-pin-status svg { flex: none; }
    .wl-disclosures { border-block: 1px solid var(--agi-ext-border); }
    .wl-section + .wl-section, .wl-details { border-top: 1px solid var(--agi-ext-border); }
    .wl-page summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: .75rem;
      min-height: var(--wl-touch-target);
      list-style: none;
      cursor: pointer;
    }
    .wl-page summary::-webkit-details-marker { display: none; }
    .wl-page summary > svg { flex: none; color: var(--agi-ext-text-muted); }
    .wl-page details[open] > summary > svg { transform: rotate(180deg); }
    .wl-section > summary { padding-block: .375rem; font-weight: 600; }
    .wl-page summary:hover > span { text-decoration: underline; text-underline-offset: .2em; }
    .wl-disclosure-body { padding: .375rem 0 1rem; }
    .wl-disclosure-body h2:not(:first-child) { margin-top: 1rem; }
    .wl-disclosure-body p { max-width: 70ch; margin: 0; color: var(--agi-ext-text-muted); }
    .wl-disclosure-body .wl-warning { margin-bottom: .875rem; }
    .wl-page a { color: var(--agi-ext-accent-text); text-decoration: underline; text-underline-offset: .18em; }

    @media (max-width: 52rem) {
      .wl-guide { grid-template-columns: minmax(0, 1fr); gap: 1.5rem; }
    }
    @media (forced-colors: active) {
      .wl-action-primary { border-color: ButtonText; }
    }
  `;
}
