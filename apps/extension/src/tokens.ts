import { agiExtensionCssVars, cssVarsToString } from '@agiworkforce/design-tokens';

const loadingMarkCss = `
.agi-loading-mark {
  object-fit: contain;
  animation: agi-loading-rotation var(--duration-spin) linear infinite;
}
@keyframes agi-loading-rotation { to { transform: rotate(360deg); } }
@keyframes agi-loading-fade { 50% { opacity: 0.35; } }
@media (prefers-reduced-motion: reduce) {
  .agi-loading-mark {
    animation: agi-loading-fade calc(2 * var(--duration-spin)) ease-in-out infinite !important;
  }
}
`;

export function getExtensionTokensCss(mode: 'dark' | 'light' = 'dark'): string {
  return `:root {\n${cssVarsToString(agiExtensionCssVars[mode])}\n}\n${loadingMarkCss}`;
}

function themed(selector: string, condition: string): string {
  return selector === ':host' ? `:host(${condition})` : `${selector}${condition}`;
}

export function getExtensionTokensCssAuto(selector = ':root'): string {
  return [
    `${selector} {`,
    'color-scheme: dark;',
    cssVarsToString(agiExtensionCssVars.dark),
    '}',
    '@media (prefers-color-scheme: light) {',
    `  ${themed(selector, ":not([data-theme='dark'])")} {`,
    'color-scheme: light;',
    cssVarsToString(agiExtensionCssVars.light),
    '  }',
    '}',
    `${themed(selector, "[data-theme='light']")} {`,
    'color-scheme: light;',
    cssVarsToString(agiExtensionCssVars.light),
    '}',
    '@media (forced-colors: active) {',
    `  ${selector} {`,
    '    --agi-ext-bg: Canvas;',
    '    --agi-ext-surface: Canvas;',
    '    --agi-ext-overlay: Canvas;',
    '    --agi-ext-raised: Canvas;',
    '    --agi-ext-raised-hover: Highlight;',
    '    --agi-ext-hover: Highlight;',
    '    --agi-ext-text: CanvasText;',
    '    --agi-ext-text-muted: CanvasText;',
    '    --agi-ext-text-placeholder: GrayText;',
    '    --agi-ext-border: CanvasText;',
    '    --agi-ext-border-strong: CanvasText;',
    '    --agi-ext-border-control: CanvasText;',
    '    --agi-ext-primary: ButtonText;',
    '    --agi-ext-on-primary: ButtonFace;',
    '    --agi-ext-primary-hover: ButtonText;',
    '    --agi-ext-accent: Highlight;',
    '    --agi-ext-accent-hover: Highlight;',
    '    --agi-ext-accent-text: LinkText;',
    '    --agi-ext-accent-secondary: Highlight;',
    '    --agi-ext-focus: Highlight;',
    '    --agi-ext-brand: Highlight;',
    '    --agi-ext-brand-alt: Highlight;',
    '    --agi-ext-on-accent: HighlightText;',
    '    --agi-ext-toggle-knob: Canvas;',
    '    --agi-ext-shadow-panel: transparent;',
    '    --agi-ext-danger: CanvasText;',
    '    --agi-ext-danger-hover: CanvasText;',
    '    --agi-ext-on-danger: Canvas;',
    '    --agi-ext-danger-text: CanvasText;',
    '    --agi-ext-danger-bg: Canvas;',
    '    --agi-ext-danger-border: CanvasText;',
    '    --agi-ext-danger-shadow: transparent;',
    '    --agi-ext-transparent-shadow: transparent;',
    '    --agi-ext-success: CanvasText;',
    '    --agi-ext-success-text: CanvasText;',
    '    --agi-ext-success-bg: Canvas;',
    '    --agi-ext-success-border: CanvasText;',
    '    --agi-ext-warning: CanvasText;',
    '    --agi-ext-warning-text: CanvasText;',
    '    --agi-ext-warning-bg: Canvas;',
    '    --agi-ext-warning-border: CanvasText;',
    '    --agi-ext-info-text: CanvasText;',
    '    --agi-ext-modal-shadow: transparent;',
    '    --agi-ext-scrim: transparent;',
    '    --agi-ext-elevation-1: none;',
    '    --agi-ext-elevation-2: none;',
    '    --agi-ext-elevation-3: none;',
    '    --agi-ext-elevation-4: none;',
    '  }',
    '}',
    loadingMarkCss,
  ].join('\n');
}
