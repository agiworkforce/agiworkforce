<!-- GENERATED FILE, do not edit.
     Source: packages/ui/design-tokens/src, apps/web/app/globals.css, apps/web/features/site/styles
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Design tokens

Every CSS custom property and every exported value the website is drawn with, with its owner, its light and dark value and whether anything reads it. What the values mean and how they are used together is in `docs/architecture/web-frontend/design-system.md`; the rules for choosing one are in `docs/standards/ui-colour-and-interaction.md` and `docs/standards/public-site-design.md`.

## How to read the tables

- **Dark** says `same` when the token has one value for both themes. A token that points at another with `var()` can still look different, because the other one changes.
- **Used** is `Yes` when a component, a page or a style rule of the web or of a shared package reads the token, by name or through a class such as `bg-card`. `Through` names a token that is read and takes its value from this one. `Other apps only` means that a surface other than the web reads it. `No` means that nothing in the repository does.
- **Other values** lists the settings and places where the token changes apart from the theme, such as higher contrast or the desktop window.
- The search reads names and class names as they are written. Read `No` as "not found", and search before you remove a token.

| Set | Owner |
| --- | --- |
| [Foundation, shared by every surface](#foundation-shared-by-every-surface) | `packages/ui/design-tokens/src/foundation.css` |
| [Chat, shared by the chat of every surface](#chat-shared-by-the-chat-of-every-surface) | `packages/ui/design-tokens/src/chat.css` |
| [Class names, shared](#class-names-shared) | `packages/ui/design-tokens/src/tailwind.css` |
| [The web app on top of that](#the-web-app-on-top-of-that) | `apps/web/app/globals.css` |
| [The public site](#the-public-site) | `apps/web/features/site/styles/tokens.css` |
| [Values for code](tokens-code.md) | `packages/ui/design-tokens/src/index.ts` |
| [Tokens of single components](#tokens-of-single-components) | the style sheet of the component |
| [Unused, repeated and overridden tokens](#unused-repeated-and-overridden-tokens) | |

## Foundation, shared by every surface

Owner: `packages/ui/design-tokens/src/foundation.css`. The canonical values. A component uses the roles (`--surface-*`, `--text-*`, `--rule-*`), never the raw colours they are made of.

### Surfaces (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--background` | `0 0% 100%` | `var(--neutral-0)` | Yes |
| `--logo-surface` | `0 0% 100%` | same | Through `--color-logo-surface` |
| `--surface-page` | `var(--n-0)` | `var(--n-1000)` | Through `--color-surface-page` |
| `--surface-subtle` | `var(--n-25)` | `var(--n-975)` | Through `--color-surface-subtle` |
| `--surface-elevated` | `var(--n-0)` | `var(--n-900)` | Yes |
| `--surface-raised` | `var(--n-0)` | `var(--n-850)` | No |
| `--surface-raised-hover` | `var(--n-100)` | `var(--n-800)` | No |
| `--surface-hover` | `var(--n-100)` | `var(--n-850)` | Through `--color-surface-hover` |
| `--surface-active` | `var(--n-200)` | `var(--n-800)` | Through `--color-surface-active` |
| `--surface-selected` | `color-mix(in srgb, var(--accent-text) 8%, var(--n-0))` | `color-mix(in srgb, var(--accent-text) 16%, var(--n-1000))` | No |
| `--scrim` | `rgb(0 0 0 / 0.7)` | same | Yes |
| `--plate-fill` | `#ffffff` | same | Yes |

### Text (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--foreground` | `0 0% 9%` | `var(--neutral-fg-1)` | Yes |
| `--logo-on-surface` | `0 0% 12%` | same | Through `--color-logo-on-surface` |
| `--text-primary` | `var(--n-950)` | `var(--n-30)` | Yes |
| `--text-secondary` | `var(--n-700)` | `var(--n-300)` | Yes |
| `--text-muted` | `var(--n-600)` | `var(--n-400)` | Yes |
| `--text-disabled` | `var(--n-400)` | `var(--n-600)` | Yes |
| `--text-inverse` | `var(--n-0)` | `var(--n-1000)` | No |
| `--action-primary` | `#2563eb` | same | Yes |
| `--action-primary-foreground` | `var(--n-0)` | same | Yes |
| `--accent-text` | `#1d4ed8` | `#96b4f5` | Yes |
| `--accent-on-fill` | `var(--n-0)` | same | Other apps only |
| `--auth-primary-on-fill` | `var(--n-0)` | `var(--n-1000)` | Yes |
| `--scrim-on-fill` | `#ffffff` | same | Yes |
| `--plate-on-fill` | `#000000` | same | Yes |
| `--plate-on-fill-inverse` | `#ffffff` | same | Yes |

### Lines (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--border` | `0 0% 89.4%` | `var(--neutral-5)` | Yes |
| `--rule-subtle` | `var(--n-100)` | `var(--n-900)` | No |
| `--rule` | `var(--n-200)` | `var(--n-800)` | Yes |
| `--rule-strong` | `#8a8a8a` | `#666666` | Yes |
| `--switch-off-edge` | `hsl(var(--muted-foreground))` | `transparent` | Yes |
| `--auth-field-line` | `var(--rule-strong)` | `#6e7482` | Yes |
| `--plate-rule` | `#d4d4d4` | same | Yes |

### Actions and accents (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--select-arrow` | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23666666' stroke-width='2' stroke-linecap='round' str...` (cut) | `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%239b9b9b' stroke-width='2' stroke-linecap='round' str...` (cut) | Yes |
| `--switch-off-fill` | `hsl(var(--input))` | `#676767` | Yes |
| `--switch-off-thumb` | `hsl(var(--background))` | `var(--n-0)` | Yes |
| `--accent-fill` | `#2563eb` | same | Other apps only |
| `--auth-primary-fill` | `var(--n-950)` | `var(--n-25)` | Yes |
| `--auth-primary-fill-hover` | `var(--n-700)` | `var(--n-100)` | Yes |
| `--auth-provider-fill` | `var(--n-100)` | `var(--n-850)` | Yes |
| `--auth-provider-fill-hover` | `var(--n-200)` | `var(--n-800)` | Yes |

### Focus and choice (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--focus-ring` | `#2563eb` | `#96b4f5` | Yes |

### Status (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--destructive-text` | `0 84.2% 45%` | `0 84% 65%` | Through `--color-danger` |
| `--danger-text` | `#c2252b` | `#f0888f` | Yes |
| `--danger-fill` | `#c9252b` | same | Through `--color-danger-fill` |
| `--danger-on-fill` | `var(--n-0)` | same | Through `--color-danger-on-fill` |
| `--warning-text` | `var(--n-950)` | `var(--n-30)` | Yes |
| `--warning-fill` | `var(--n-950)` | `var(--n-30)` | Yes |
| `--warning-on-fill` | `var(--n-0)` | `var(--n-1000)` | Through `--color-warning-on-fill` |
| `--success-text` | `#1e744b` | `#5ec292` | Yes |
| `--success-fill` | `#1b6b45` | same | Through `--color-success-fill` |
| `--success-on-fill` | `var(--n-0)` | same | Through `--color-success-on-fill` |
| `--info-text` | `#1a6aa4` | `#63b3e0` | Yes |
| `--info-fill` | `#1a689e` | same | Through `--color-info-fill` |
| `--info-on-fill` | `var(--n-0)` | same | Other apps only |

### Type (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--type-display-size` | `1.75rem` | same | Through `--text-display` |
| `--type-display-height` | `1.2` | same | Through `--text-display--line-height` |
| `--type-display-weight` | `600` | same | Through `--text-display--font-weight` |
| `--type-display-tracking` | `-0.02em` | same | Through `--text-display--letter-spacing` |
| `--type-h1-size` | `1.5rem` | same | Through `--chat-type-heading-1-size` |
| `--type-h1-height` | `1.25` | same | Through `--text-h1--line-height` |
| `--type-h1-weight` | `600` | same | Through `--chat-type-heading-1-weight` |
| `--type-h1-tracking` | `-0.015em` | same | Yes |
| `--type-h2-size` | `1.25rem` | same | Through `--chat-type-heading-2-size` |
| `--type-h2-height` | `1.3` | same | Through `--text-h2--line-height` |
| `--type-h2-weight` | `600` | same | Through `--chat-type-heading-2-weight` |
| `--type-h2-tracking` | `-0.01em` | same | Yes |
| `--type-h3-size` | `1.125rem` | same | Through `--text-h3` |
| `--type-h3-height` | `1.35` | same | Through `--text-h3--line-height` |
| `--type-h3-weight` | `600` | same | Through `--chat-type-heading-3-weight` |
| `--type-h3-tracking` | `-0.005em` | same | Through `--text-h3--letter-spacing` |
| `--type-h4-size` | `1rem` | same | Through `--text-h4` |
| `--type-h4-height` | `1.4` | same | Through `--text-h4--line-height` |
| `--type-h4-weight` | `600` | same | Through `--text-h4--font-weight` |
| `--type-h4-tracking` | `0` | same | Through `--text-h4--letter-spacing` |
| `--type-h5-size` | `0.875rem` | same | Through `--text-h5` |
| `--type-h5-height` | `1.4` | same | Through `--text-h5--line-height` |
| `--type-h5-weight` | `600` | same | Through `--text-h5--font-weight` |
| `--type-h5-tracking` | `0` | same | Through `--text-h5--letter-spacing` |
| `--type-body-size` | `1rem` | same | Through `--chat-type-body-size` |
| `--type-body-height` | `1.6` | same | Other apps only |
| `--type-body-weight` | `400` | same | Through `--chat-type-body-weight` |
| `--type-body-tracking` | `0` | same | No |
| `--type-body-small-size` | `0.875rem` | same | Yes |
| `--type-body-small-height` | `1.55` | same | Other apps only |
| `--type-body-small-weight` | `400` | same | No |
| `--type-body-small-tracking` | `0` | same | No |
| `--type-label-size` | `0.875rem` | same | Other apps only |
| `--type-label-height` | `1.3` | same | Other apps only |
| `--type-label-weight` | `500` | same | No |
| `--type-label-tracking` | `0` | same | No |
| `--type-caption-size` | `0.75rem` | same | Through `--text-caption` |
| `--type-caption-height` | `1.4` | same | Through `--text-caption--line-height` |
| `--type-caption-weight` | `400` | same | Through `--text-caption--font-weight` |
| `--type-caption-tracking` | `0.005em` | same | Through `--text-caption--letter-spacing` |
| `--type-metadata-size` | `0.75rem` | same | Through `--text-metadata` |
| `--type-metadata-height` | `1.35` | same | Through `--text-metadata--line-height` |
| `--type-metadata-weight` | `500` | same | Through `--text-metadata--font-weight` |
| `--type-metadata-tracking` | `0.01em` | same | Through `--text-metadata--letter-spacing` |
| `--type-code-size` | `0.8125rem` | same | Other apps only |
| `--type-code-height` | `1.5` | same | Other apps only |
| `--type-code-weight` | `400` | same | No |
| `--type-code-tracking` | `0` | same | No |

### Space, widths and heights (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--stroke-hairline` | `1px` | same | Other apps only |
| `--space-1` | `4px` | same | Yes |
| `--space-2` | `8px` | same | Yes |
| `--space-3` | `12px` | same | Yes |
| `--space-4` | `16px` | same | Yes |
| `--space-5` | `24px` | same | Yes |
| `--space-6` | `32px` | same | Yes |
| `--space-7` | `48px` | same | Yes |
| `--space-8` | `64px` | same | No |
| `--space-9` | `96px` | same | No |
| `--space-10` | `128px` | same | No |
| `--measure-prose` | `68ch` | same | Yes |
| `--measure-content` | `1180px` | same | Through `--container-content` |
| `--measure-wide` | `1440px` | same | No |
| `--gutter-compact` | `var(--space-4)` | same | Through `--spacing-gutter-compact` |
| `--gutter-regular` | `var(--space-5)` | same | Through `--spacing-gutter-regular` |
| `--gutter-wide` | `var(--space-6)` | same | Through `--spacing-gutter-wide` |

### Corners (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--corner-detail` | `2px` | same | Yes |
| `--corner-compact` | `4px` | same | Yes |
| `--corner-control` | `6px` | same | Yes |
| `--corner-field` | `8px` | same | Yes |
| `--corner-menu` | `10px` | same | Yes |
| `--corner-surface` | `12px` | same | Yes |
| `--corner-bubble` | `14px` | same | Yes |
| `--corner-panel` | `16px` | same | Yes |
| `--corner-overlay` | `24px` | same | Yes |
| `--corner-hero` | `32px` | same | Yes |
| `--corner-pill` | `9999px` | same | Yes |

### Shadows (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--elevation-1` | `0 1px 2px rgb(8 10 12 / 0.06)` | `0 1px 2px rgb(0 0 0 / 0.5)` | No |
| `--elevation-2` | `0 2px 4px rgb(8 10 12 / 0.06), 0 4px 12px -4px rgb(8 10 12 / 0.1)` | `0 2px 4px rgb(0 0 0 / 0.4), 0 4px 12px -4px rgb(0 0 0 / 0.6)` | Yes |
| `--elevation-3` | `0 4px 8px rgb(8 10 12 / 0.06), 0 12px 32px -8px rgb(8 10 12 / 0.14)` | `0 4px 8px rgb(0 0 0 / 0.4), 0 12px 32px -8px rgb(0 0 0 / 0.7)` | Through `--chat-shadow-lg` |
| `--elevation-4` | `0 8px 16px rgb(8 10 12 / 0.08), 0 24px 64px -12px rgb(8 10 12 / 0.2)` | `0 8px 16px rgb(0 0 0 / 0.45), 0 24px 64px -12px rgb(0 0 0 / 0.8)` | Through `--agi-shadow-lift` |

### Movement (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--duration-instant` | `90ms` | same | Through `--transition-duration-instant` |
| `--duration-quick` | `160ms` | same | Yes |
| `--duration-moved` | `260ms` | same | Yes |
| `--duration-reveal` | `700ms` | same | Yes |
| `--duration-mark-flow` | `4200ms` | same | Yes |
| `--curve-standard` | `cubic-bezier(0.2, 0, 0, 1)` | same | Yes |
| `--curve-exit` | `cubic-bezier(0.4, 0, 1, 1)` | same | No |
| `--curve-spring` | `cubic-bezier(0.22, 1.2, 0.36, 1)` | same | No |
| `--curve-reveal` | `cubic-bezier(0.22, 1, 0.36, 1)` | same | Yes |

### Order of layers (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--z-behind-far` | `-2` | same | No |
| `--z-behind` | `-1` | same | Yes |
| `--z-base` | `0` | same | Yes |
| `--z-content` | `1` | same | Yes |
| `--z-content-raised` | `2` | same | Yes |
| `--z-control` | `10` | same | Yes |
| `--z-content-sticky` | `20` | same | Yes |
| `--z-banner` | `25` | same | Yes |
| `--z-panel-backdrop` | `30` | same | Yes |
| `--z-panel` | `40` | same | Yes |
| `--z-panel-raised` | `45` | same | Yes |
| `--z-dropdown` | `50` | same | Yes |
| `--z-navigation` | `60` | same | Yes |
| `--z-navigation-sticky` | `70` | same | No |
| `--z-sticky` | `100` | same | Yes |
| `--z-overlay` | `200` | same | Yes |
| `--z-overlay-panel` | `210` | same | Yes |
| `--z-modal` | `300` | same | Yes |
| `--z-popover` | `350` | same | Yes |
| `--z-tooltip` | `380` | same | Yes |
| `--z-notification` | `400` | same | Yes |
| `--z-fullscreen` | `9999` | same | Yes |
| `--z-skip-link` | `10000` | same | Yes |

### Code, diagrams and changes (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--diff-added-fill` | `#dcf5e4` | `#0f2e1d` | Yes |
| `--diff-added-text` | `#0f5a32` | `#7fd6a8` | Yes |
| `--diff-removed-fill` | `#fde6e6` | `#3a1216` | Yes |
| `--diff-removed-text` | `#8f1d22` | `#f5a3a8` | Yes |

### Terminal colours (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--hue-terminal-light-black` | `#000000` | same | No |
| `--hue-terminal-light-red` | `#cd3131` | same | No |
| `--hue-terminal-light-green` | `#00bc00` | same | No |
| `--hue-terminal-light-yellow` | `#949800` | same | No |
| `--hue-terminal-light-blue` | `#0451a5` | same | No |
| `--hue-terminal-light-magenta` | `#bc05bc` | same | No |
| `--hue-terminal-light-cyan` | `#0598bc` | same | No |
| `--hue-terminal-light-white` | `#555555` | same | No |
| `--hue-terminal-light-bright-black` | `#666666` | same | No |
| `--hue-terminal-light-bright-red` | `#cd3131` | same | No |
| `--hue-terminal-light-bright-green` | `#14ce14` | same | No |
| `--hue-terminal-light-bright-yellow` | `#b5ba00` | same | No |
| `--hue-terminal-light-bright-blue` | `#0451a5` | same | No |
| `--hue-terminal-light-bright-magenta` | `#bc05bc` | same | No |
| `--hue-terminal-light-bright-cyan` | `#0598bc` | same | No |
| `--hue-terminal-light-bright-white` | `#a5a5a5` | same | No |
| `--hue-terminal-dark-black` | `#000000` | same | No |
| `--hue-terminal-dark-red` | `#cd3131` | same | No |
| `--hue-terminal-dark-green` | `#0dbc79` | same | No |
| `--hue-terminal-dark-yellow` | `#e5e510` | same | No |
| `--hue-terminal-dark-blue` | `#2472c8` | same | No |
| `--hue-terminal-dark-magenta` | `#bc3fbc` | same | No |
| `--hue-terminal-dark-cyan` | `#11a8cd` | same | No |
| `--hue-terminal-dark-white` | `#e5e5e5` | same | No |
| `--hue-terminal-dark-bright-black` | `#666666` | same | No |
| `--hue-terminal-dark-bright-red` | `#f14c4c` | same | No |
| `--hue-terminal-dark-bright-green` | `#23d18b` | same | No |
| `--hue-terminal-dark-bright-yellow` | `#f5f543` | same | No |
| `--hue-terminal-dark-bright-blue` | `#3b8eea` | same | No |
| `--hue-terminal-dark-bright-magenta` | `#d670d6` | same | No |
| `--hue-terminal-dark-bright-cyan` | `#29b8db` | same | No |
| `--hue-terminal-dark-bright-white` | `#e5e5e5` | same | No |
| `--terminal-ansi-black` | `var(--hue-terminal-light-black)` | `var(--hue-terminal-dark-black)` | No |
| `--terminal-ansi-red` | `var(--hue-terminal-light-red)` | `var(--hue-terminal-dark-red)` | No |
| `--terminal-ansi-green` | `var(--hue-terminal-light-green)` | `var(--hue-terminal-dark-green)` | No |
| `--terminal-ansi-yellow` | `var(--hue-terminal-light-yellow)` | `var(--hue-terminal-dark-yellow)` | No |
| `--terminal-ansi-blue` | `var(--hue-terminal-light-blue)` | `var(--hue-terminal-dark-blue)` | No |
| `--terminal-ansi-magenta` | `var(--hue-terminal-light-magenta)` | `var(--hue-terminal-dark-magenta)` | No |
| `--terminal-ansi-cyan` | `var(--hue-terminal-light-cyan)` | `var(--hue-terminal-dark-cyan)` | No |
| `--terminal-ansi-white` | `var(--hue-terminal-light-white)` | `var(--hue-terminal-dark-white)` | No |
| `--terminal-ansi-bright-black` | `var(--hue-terminal-light-bright-black)` | `var(--hue-terminal-dark-bright-black)` | No |
| `--terminal-ansi-bright-red` | `var(--hue-terminal-light-bright-red)` | `var(--hue-terminal-dark-bright-red)` | No |
| `--terminal-ansi-bright-green` | `var(--hue-terminal-light-bright-green)` | `var(--hue-terminal-dark-bright-green)` | No |
| `--terminal-ansi-bright-yellow` | `var(--hue-terminal-light-bright-yellow)` | `var(--hue-terminal-dark-bright-yellow)` | No |
| `--terminal-ansi-bright-blue` | `var(--hue-terminal-light-bright-blue)` | `var(--hue-terminal-dark-bright-blue)` | No |
| `--terminal-ansi-bright-magenta` | `var(--hue-terminal-light-bright-magenta)` | `var(--hue-terminal-dark-bright-magenta)` | No |
| `--terminal-ansi-bright-cyan` | `var(--hue-terminal-light-bright-cyan)` | `var(--hue-terminal-dark-bright-cyan)` | No |
| `--terminal-ansi-bright-white` | `var(--hue-terminal-light-bright-white)` | `var(--hue-terminal-dark-bright-white)` | No |

### Logo and mark (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--symbol-ribbon-shine` | `#ffffff` | same | Yes |
| `--symbol-shine-band` | `path('M -8 -23 C -2 -30 5 -24 4 -16 C 13 -17 9 -5 5 -2 C 13 5 8 10 3 11 C 8 22 -1 29 -6 22 C -14 24 -9 11 -5 7 C -13 1 -8 -6 -5 -8 C -13 -14 -14 -20 -8 -23 Z')` | same | Yes |
| `--symbol-shine-path` | `path('M 50 24 C 55 24 60 38 66 49 C 72 60 84 79 75 80 C 66 81 60 75 50 75 C 40 75 25 84 23 77 C 21 70 32 52 38 41 C 44 30 45 24 50 24 Z')` | same | Yes |

### Raw colours (foundation.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--n-0` | `#ffffff` | same | Yes |
| `--n-20` | `#f7f7f7` | same | Through `--agi-ground-2` |
| `--n-25` | `#fafafa` | same | Through `--agi-surface-wash` |
| `--n-30` | `#ececec` | same | Through `--agi-ink` |
| `--n-50` | `#f7f7f7` | same | No |
| `--n-100` | `#f1f1f1` | same | Through `--auth-primary-fill-hover` |
| `--n-200` | `#e4e4e4` | same | Through `--agi-rule` |
| `--n-300` | `#d0d0d0` | same | Through `--agi-ink-2` |
| `--n-400` | `#9b9b9b` | same | Yes |
| `--n-500` | `#787878` | same | No |
| `--n-600` | `#666666` | same | Through `--agi-ink-3` |
| `--n-700` | `#3f3f3f` | same | Yes |
| `--n-800` | `#222222` | same | Through `--agi-rule` |
| `--n-850` | `#1c1c1c` | same | Through `--auth-provider-fill` |
| `--n-900` | `#111111` | same | Through `--agi-card` |
| `--n-950` | `#171717` | same | Yes |
| `--n-975` | `#0b0b0b` | same | Through `--surface-subtle` |
| `--n-1000` | `#000000` | same | Through `--agi-ground` |
| `--neutral-0` | `0 0% 0%` | same | Through `--background` |
| `--neutral-list` | `0 0% 4.3%` | same | Through `--chat-sidebar-bg` |
| `--neutral-1` | `0 0% 6.7%` | same | Through `--card` |
| `--neutral-2` | `0 0% 8.6%` | same | No |
| `--neutral-3` | `0 0% 11%` | same | Through `--accent` |
| `--neutral-4` | `0 0% 14.9%` | same | Through `--chat-code-copy-hover-bg` |
| `--neutral-5` | `0 0% 13.3%` | same | Through `--border` |
| `--neutral-6` | `0 0% 22.7%` | same | Through `--agi-rule-strong` |
| `--neutral-fg-1` | `0 0% 92.5%` | same | Through `--card-foreground` |
| `--neutral-fg-2` | `0 0% 81.6%` | same | Through `--chat-text-secondary` |
| `--neutral-fg-3` | `0 0% 60.8%` | same | Through `--chat-badge-neutral` |
| `--hue-cream-50` | `#fcfcf9` | same | Other apps only |
| `--hue-cream-100` | `#f9f9f6` | same | Other apps only |
| `--hue-cream-200` | `#f5f5f2` | same | Other apps only |
| `--hue-charcoal-700` | `#363838` | same | Other apps only |
| `--hue-charcoal-800` | `#2a2c2c` | same | Other apps only |
| `--hue-charcoal-900` | `#1f2121` | same | Other apps only |
| `--hue-terra-cotta` | `#da7756` | same | Other apps only |
| `--hue-terra-cotta-50` | `#f9e8e1` | same | Other apps only |
| `--hue-terra-cotta-100` | `#f5d4c8` | same | Other apps only |
| `--hue-terra-cotta-200` | `#ecad96` | same | Other apps only |
| `--hue-terra-cotta-300` | `#e38664` | same | Other apps only |
| `--hue-terra-cotta-400` | `#da7332` | same | Other apps only |
| `--hue-terra-cotta-500` | `#da7756` | same | Other apps only |
| `--hue-terra-cotta-600` | `#bd5d3a` | same | Other apps only |
| `--hue-terra-cotta-700` | `#743924` | same | Other apps only |
| `--hue-terra-cotta-800` | `#4d2618` | same | Other apps only |
| `--hue-terra-cotta-900` | `#27130c` | same | Other apps only |
| `--hue-warm-peach` | `#f5c1a9` | same | Other apps only |
| `--hue-warm-peach-50` | `#ffffff` | same | Other apps only |
| `--hue-warm-peach-100` | `#fef9f6` | same | Other apps only |
| `--hue-warm-peach-200` | `#fce8dd` | same | Other apps only |
| `--hue-warm-peach-300` | `#fad7c4` | same | Other apps only |
| `--hue-warm-peach-400` | `#f7c9b6` | same | Other apps only |
| `--hue-warm-peach-500` | `#f5c1a9` | same | Other apps only |
| `--hue-warm-peach-600` | `#f0a481` | same | Other apps only |
| `--hue-warm-peach-700` | `#eb8759` | same | Other apps only |
| `--hue-warm-peach-800` | `#e66a31` | same | Other apps only |
| `--hue-warm-peach-900` | `#c64f14` | same | Other apps only |
| `--hue-teal` | `#21808d` | same | Yes |
| `--hue-teal-50` | `#8fd9e3` | same | Other apps only |
| `--hue-teal-100` | `#7dd3df` | same | Other apps only |
| `--hue-teal-200` | `#5ac7d7` | same | Other apps only |
| `--hue-teal-300` | `#3ab5c5` | same | Other apps only |
| `--hue-teal-400` | `#2d9ba8` | same | Other apps only |
| `--hue-teal-500` | `#21808d` | same | Other apps only |
| `--hue-teal-600` | `#196068` | same | Other apps only |
| `--hue-teal-700` | `#124043` | same | Other apps only |
| `--hue-teal-800` | `#0a201e` | same | Other apps only |
| `--hue-teal-900` | `#000000` | same | Other apps only |
| `--hue-agent-thinking` | `#a855f7` | same | Other apps only |
| `--hue-agent-active` | `#3b82f6` | same | Other apps only |
| `--hue-agent-success` | `#10b981` | same | Other apps only |
| `--hue-agent-error` | `#ef4444` | same | Other apps only |
| `--hue-agent-warning` | `#f59e0b` | same | Other apps only |
| `--brand-google-blue` | `#4285f4` | same | Yes |
| `--brand-google-red` | `#ea4335` | same | Yes |
| `--brand-google-yellow` | `#fbbc05` | same | Yes |
| `--brand-google-green` | `#34a853` | same | Yes |
| `--brand-microsoft-red` | `#f25022` | same | Yes |
| `--brand-microsoft-green` | `#7fba00` | same | Yes |
| `--brand-microsoft-blue` | `#00a4ef` | same | Yes |
| `--brand-microsoft-yellow` | `#ffb900` | same | Yes |

## Chat, shared by the chat of every surface

Owner: `packages/ui/design-tokens/src/chat.css`. What the shared chat components read. The pages inside the app use them too.

### Surfaces (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-bg` | `#ffffff` | `hsl(var(--neutral-0))` | Yes |
| `--chat-surface-base` | `#ffffff` | `hsl(var(--neutral-0))` | Yes |
| `--chat-surface-elevated` | `#ffffff` | `hsl(var(--neutral-1))` | Yes |
| `--chat-surface-overlay` | `#ffffff` | `hsl(var(--neutral-1))` | Yes |
| `--chat-surface-hover` | `#f1f1f1` | `hsl(var(--neutral-3))` | Yes |
| `--chat-surface-selected` | `#e8e8e8` | `hsl(var(--neutral-4))` | Yes |
| `--chat-sidebar-bg` | `#f7f7f7` | `hsl(var(--neutral-list))` | Yes |
| `--chat-input-bg` | `#ffffff` | `hsl(var(--neutral-1))` | Yes |
| `--chat-user-bubble-bg` | `#f1f1f1` | `hsl(var(--neutral-3))` | Yes |
| `--chat-loading-placeholder` | `#f1f1f1` | `hsl(var(--neutral-3))` | Yes |
| `--chat-loading-indicator` | `#666666` | `hsl(var(--neutral-fg-3))` | Yes |
| `--chat-voice-orb-core` | `#8f97ee` | `#7e88e6` | Yes |
| `--chat-voice-orb-rim` | `#f3f4fd` | `#eceefb` | Yes |
| `--chat-voice-orb-band` | `rgba(255, 255, 255, 0.55)` | `rgba(255, 255, 255, 0.42)` | Yes |
| `--chat-voice-orb-halo` | `rgba(143, 151, 238, 0.16)` | `rgba(126, 136, 230, 0.22)` | Yes |

### Text (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-fg` | `#171717` | `hsl(var(--neutral-fg-1))` | Yes |
| `--chat-text-primary` | `#171717` | `hsl(var(--neutral-fg-1))` | Yes |
| `--chat-text-secondary` | `#3f3f3f` | `hsl(var(--neutral-fg-2))` | Yes |
| `--chat-text-muted` | `#666666` | `hsl(var(--neutral-fg-3))` | Yes |
| `--chat-text-placeholder` | `#666666` | `hsl(var(--neutral-fg-3))` | Yes |
| `--chat-accent-on-primary` | `#ffffff` | same | Yes |
| `--chat-accent-primary-text` | `#2563eb` | `#96b4f5` | Yes |
| `--chat-accent-on-secondary` | `var(--chat-accent-on-primary)` | same | Yes |
| `--chat-thinking-text` | `#3f3f3f` | `hsl(var(--neutral-fg-2))` | Yes |

### Lines (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-border` | `#e4e4e4` | `hsl(var(--neutral-5))` | Yes |
| `--chat-border-strong` | `#d0d0d0` | `hsl(var(--neutral-6))` | Yes |
| `--chat-border-subtle` | `#e4e4e4` | `hsl(var(--neutral-5))` | Yes |
| `--chat-thinking-line` | `#e4e4e4` | `hsl(var(--neutral-5))` | Yes |

### Actions and accents (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-switch-ground` | `#e8e8e8` | `hsl(var(--neutral-3))` | Yes |
| `--chat-switch-chosen` | `#ffffff` | `#333333` | Yes |
| `--chat-accent-primary` | `#2563eb` | same | Yes |
| `--chat-accent-primary-contrast` | `var(--chat-accent-on-secondary)` | same | Other apps only |
| `--chat-accent-secondary` | `var(--chat-accent-primary)` | same | Yes |
| `--chat-accent-secondary-soft` | `color-mix(in srgb, var(--chat-accent-primary) 12%, transparent)` | same | Other apps only |

### Focus and choice (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-focus-ring` | `var(--focus-ring)` | same | Yes |

### Status (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-badge-neutral` | `#666666` | `hsl(var(--neutral-fg-3))` | Yes |
| `--chat-destructive` | `#dc2626` | `#ef4444` | Yes |
| `--chat-destructive-text` | `#b91c1c` | `#f8919a` | Yes |
| `--chat-destructive-on-fill` | `#ffffff` | same | Yes |
| `--chat-info` | `#2563eb` | `#3b82f6` | Yes |
| `--chat-info-text` | `#1d4ed8` | `#93c5fd` | Yes |
| `--chat-success` | `#16a34a` | `#22c55e` | Yes |
| `--chat-success-text` | `#166534` | `#5ec292` | Yes |
| `--chat-warning` | `#d97706` | `#f59e0b` | Yes |
| `--chat-warning-bg` | `var(--chat-surface-elevated)` | same | Yes |
| `--chat-warning-border` | `var(--chat-border)` | same | Yes |
| `--chat-warning-fg` | `var(--chat-text-primary)` | same | Yes |

### Type (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-font-sans` | `var(--font-mona-app, 'Mona Sans'), -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol...` (cut) | same | Yes |
| `--chat-font-serif` | `var(--font-newsreader, 'Newsreader'), Georgia, 'Times New Roman', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` | same | No |
| `--chat-font-display` | `var(--font-newsreader, 'Newsreader'), Georgia, 'Times New Roman', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` | same | No |
| `--chat-font-greeting` | `var(--font-mona-app, 'Mona Sans'), -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol...` (cut) | same | Yes |
| `--chat-font-mono` | `var(--font-mona-mono, 'Mona Sans Mono'), 'SF Mono', 'Menlo', 'Monaco', 'Consolas', monospace, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Co...` (cut) | same | Yes |
| `--chat-type-body-size` | `var(--type-body-size)` | same | Yes |
| `--chat-type-body-height` | `1.625` | same | Yes |
| `--chat-type-body-weight` | `var(--type-body-weight)` | same | Yes |
| `--chat-type-heading-1-size` | `var(--type-h1-size)` | same | Yes |
| `--chat-type-heading-1-height` | `1.3333333333333333` | same | Yes |
| `--chat-type-heading-1-weight` | `var(--type-h1-weight)` | same | Yes |
| `--chat-type-heading-2-size` | `var(--type-h2-size)` | same | Yes |
| `--chat-type-heading-2-height` | `1.4` | same | Yes |
| `--chat-type-heading-2-weight` | `var(--type-h2-weight)` | same | Yes |
| `--chat-type-heading-3-size` | `1.0625rem` | same | Yes |
| `--chat-type-heading-3-height` | `1.411764705882353` | same | Yes |
| `--chat-type-heading-3-weight` | `var(--type-h3-weight)` | same | Yes |
| `--chat-type-writing-subject-size` | `var(--type-body-size)` | same | Yes |
| `--chat-type-writing-subject-height` | `1.5` | same | Yes |
| `--chat-type-writing-subject-weight` | `var(--type-body-weight)` | same | Yes |

### Space, widths and heights (chat.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--chat-window-title-strip` | `44px` | same | Yes |  |
| `--chat-window-title-strip-inset` | `84px` | same | Through `--agi-window-traffic-inset` |  |
| `--mermaid-inline-max-height` | only as in the last column |  | Yes | `min(70vh, 34rem)` in `.mermaid-diagram` |

### Corners (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-radius-sm` | `var(--corner-control)` | same | Yes |
| `--chat-radius-md` | `var(--corner-field)` | same | Yes |
| `--chat-radius-lg` | `var(--corner-surface)` | same | Yes |
| `--chat-radius-xl` | `var(--corner-panel)` | same | Yes |
| `--chat-radius-2xl` | `var(--corner-overlay)` | same | Yes |
| `--chat-user-bubble-radius` | `var(--corner-bubble)` | same | Yes |

### Shadows (chat.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--chat-shadow-lg` | `var(--elevation-3)` | same | Yes |

### Code, diagrams and changes (chat.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--chat-code-bg` | `#f3f3f3` | `#161616` | Yes |  |
| `--chat-code-header-bg` | `#ebebeb` | `hsl(var(--neutral-4))` | Yes |  |
| `--chat-code-border` | `#e4e4e4` | `hsl(var(--neutral-5))` | Yes |  |
| `--chat-code-text` | `#171717` | `hsl(var(--neutral-fg-1))` | Yes |  |
| `--chat-code-lang-label` | `#666666` | `hsl(var(--neutral-fg-3))` | Yes |  |
| `--chat-code-copy-hover-bg` | `#ebebeb` | `hsl(var(--neutral-4))` | Yes |  |
| `--chat-code-copy-hover-fg` | `#171717` | `hsl(var(--neutral-fg-1))` | Yes |  |
| `--chat-code-syntax-keyword` | `#cf222e` | `#ff7b72` | Yes |  |
| `--chat-code-syntax-string` | `#0a3069` | `#a5d6ff` | Yes |  |
| `--chat-code-syntax-comment` | `#57606a` | `#8b949e` | Yes |  |
| `--chat-code-syntax-number` | `#0550ae` | `#79c0ff` | Yes |  |
| `--chat-code-syntax-function` | `#8250df` | `#d2a8ff` | Yes |  |
| `--chat-code-syntax-type` | `#953800` | `#ffa657` | Yes |  |
| `--mermaid-node-fill` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-text-primary) 8%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-node-stroke` | only as in the last column |  | Yes | `var(--chat-border-strong)` in `.mermaid-diagram` |
| `--mermaid-line` | only as in the last column |  | Yes | `var(--chat-text-muted)` in `.mermaid-diagram` |
| `--mermaid-start-fill` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-info) 24%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-start-stroke` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-info) 60%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-end-fill` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-success) 24%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-end-stroke` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-success) 60%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-decision-fill` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-accent-primary) 22%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-decision-stroke` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-accent-primary) 60%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-root-fill` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-text-primary) 16%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-root-stroke` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-text-primary) 55%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-branch-fill` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-accent-primary) 26%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-branch-stroke` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-accent-primary) 65%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-caution-fill` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-warning) 24%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-caution-stroke` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-warning) 70%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-danger-fill` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-destructive) 20%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-danger-stroke` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-destructive) 60%, var(--chat-bg))` in `.mermaid-diagram` |
| `--mermaid-scroll-cue-tint` | only as in the last column |  | Yes | `color-mix(in srgb, var(--chat-text-primary) 14%, transparent)` in `.mermaid-scroll-cue` |

## Class names, shared

Owner: `packages/ui/design-tokens/src/tailwind.css`. Names that Tailwind turns into classes, such as `rounded-md` from `--radius-md`. Each one points at a foundation token. Tailwind writes the value into the class, so most of these names are not on the page as custom properties: use the class, not `var()`.

### Type (tailwind.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--text-display` | `var(--type-display-size)` | same | Yes |
| `--text-display--line-height` | `var(--type-display-height)` | same | Yes |
| `--text-display--font-weight` | `var(--type-display-weight)` | same | Yes |
| `--text-display--letter-spacing` | `var(--type-display-tracking)` | same | Yes |
| `--text-h1` | `var(--type-h1-size)` | same | Yes |
| `--text-h1--line-height` | `var(--type-h1-height)` | same | Yes |
| `--text-h1--font-weight` | `var(--type-h1-weight)` | same | Yes |
| `--text-h1--letter-spacing` | `var(--type-h1-tracking)` | same | Yes |
| `--text-h2` | `var(--type-h2-size)` | same | Yes |
| `--text-h2--line-height` | `var(--type-h2-height)` | same | Yes |
| `--text-h2--font-weight` | `var(--type-h2-weight)` | same | Yes |
| `--text-h2--letter-spacing` | `var(--type-h2-tracking)` | same | Yes |
| `--text-h3` | `var(--type-h3-size)` | same | Yes |
| `--text-h3--line-height` | `var(--type-h3-height)` | same | Yes |
| `--text-h3--font-weight` | `var(--type-h3-weight)` | same | Yes |
| `--text-h3--letter-spacing` | `var(--type-h3-tracking)` | same | Yes |
| `--text-h4` | `var(--type-h4-size)` | same | Yes |
| `--text-h4--line-height` | `var(--type-h4-height)` | same | Yes |
| `--text-h4--font-weight` | `var(--type-h4-weight)` | same | Yes |
| `--text-h4--letter-spacing` | `var(--type-h4-tracking)` | same | Yes |
| `--text-h5` | `var(--type-h5-size)` | same | Yes |
| `--text-h5--line-height` | `var(--type-h5-height)` | same | Yes |
| `--text-h5--font-weight` | `var(--type-h5-weight)` | same | Yes |
| `--text-h5--letter-spacing` | `var(--type-h5-tracking)` | same | Yes |
| `--text-caption` | `var(--type-caption-size)` | same | Yes |
| `--text-caption--line-height` | `var(--type-caption-height)` | same | Yes |
| `--text-caption--font-weight` | `var(--type-caption-weight)` | same | Yes |
| `--text-caption--letter-spacing` | `var(--type-caption-tracking)` | same | Yes |
| `--text-metadata` | `var(--type-metadata-size)` | same | Yes |
| `--text-metadata--line-height` | `var(--type-metadata-height)` | same | Yes |
| `--text-metadata--font-weight` | `var(--type-metadata-weight)` | same | Yes |
| `--text-metadata--letter-spacing` | `var(--type-metadata-tracking)` | same | Yes |

### Space, widths and heights (tailwind.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--container-reading` | `var(--measure-prose)` | same | No |
| `--container-content` | `var(--measure-content)` | same | Yes |
| `--container-wide` | `var(--measure-wide)` | same | No |
| `--spacing-space-2` | `var(--space-2)` | same | No |
| `--spacing-space-3` | `var(--space-3)` | same | No |
| `--spacing-gutter-compact` | `var(--gutter-compact)` | same | Yes |
| `--spacing-gutter-regular` | `var(--gutter-regular)` | same | Yes |
| `--spacing-gutter-wide` | `var(--gutter-wide)` | same | Yes |
| `--agi-header-height-compact` | `3rem` | same | Yes |

### Corners (tailwind.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--radius-xs` | `var(--corner-detail)` | same | Yes |
| `--radius-compact` | `var(--corner-compact)` | same | Yes |
| `--radius-sm` | `var(--corner-control)` | same | Yes |
| `--radius-md` | `var(--corner-field)` | same | Yes |
| `--radius-menu` | `var(--corner-menu)` | same | Yes |
| `--radius-lg` | `var(--corner-surface)` | same | Yes |
| `--radius-xl` | `var(--corner-panel)` | same | Yes |
| `--radius-2xl` | `var(--corner-overlay)` | same | Yes |
| `--radius-3xl` | `var(--corner-hero)` | same | No |
| `--radius-control` | `var(--corner-control)` | same | Yes |
| `--radius-surface` | `var(--corner-surface)` | same | Yes |
| `--radius-pill` | `var(--corner-pill)` | same | No |

### Shadows (tailwind.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--shadow-e1` | `var(--elevation-1)` | same | No |
| `--shadow-e2` | `var(--elevation-2)` | same | Yes |
| `--shadow-e3` | `var(--elevation-3)` | same | Yes |
| `--shadow-e4` | `var(--elevation-4)` | same | Yes |

### Movement (tailwind.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--transition-duration-instant` | `var(--duration-instant)` | same | Yes |
| `--transition-duration-quick` | `var(--duration-quick)` | same | Yes |
| `--transition-duration-moved` | `var(--duration-moved)` | same | Yes |
| `--transition-duration-reveal` | `var(--duration-reveal)` | same | Yes |
| `--ease-standard` | `var(--curve-standard)` | same | Yes |
| `--ease-exit` | `var(--curve-exit)` | same | No |
| `--ease-spring` | `var(--curve-spring)` | same | No |
| `--ease-reveal` | `var(--curve-reveal)` | same | Yes |

## The web app on top of that

Owner: `apps/web/app/globals.css`. What the web adds or maps for the signed-in pages: its class names, the `--agi-*` set of the pages marked `data-design="agi"`, and the measures of the chat column and of the desktop window.

### Surfaces (globals.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--color-surface-page` | `var(--surface-page)` | same | Yes |  |
| `--color-surface-subtle` | `var(--surface-subtle)` | same | Yes |  |
| `--color-surface-elevated` | `var(--surface-elevated)` | same | Yes |  |
| `--color-surface-hover` | `var(--surface-hover)` | same | Yes |  |
| `--color-surface-active` | `var(--surface-active)` | same | Yes |  |
| `--color-background` | `hsl(var(--background))` | same | Yes |  |
| `--color-card` | `hsl(var(--card))` | same | Yes |  |
| `--color-popover` | `hsl(var(--popover))` | same | Yes |  |
| `--color-muted` | `hsl(var(--muted))` | same | Yes |  |
| `--color-logo-surface` | `hsl(var(--logo-surface))` | same | Yes |  |
| `--color-input` | `hsl(var(--input))` | same | Yes |  |
| `--card` | `0 0% 100%` | `var(--neutral-1)` | Yes |  |
| `--popover` | `0 0% 100%` | `var(--neutral-1)` | Through `--color-popover` |  |
| `--muted` | `0 0% 94.5%` | `var(--neutral-3)` | Yes |  |
| `--input` | `0 0% 81.2%` | `var(--neutral-6)` | Through `--color-input` | `215 35% 38%` in `@media (prefers-contrast: more) :root`<br>`0 0% 68%` in `@media (prefers-contrast: more) .dark`<br>`215 35% 38%` in `html[data-contrast='more']`<br>`0 0% 68%` in `html[data-contrast='more'].dark` |
| `--sidebar-background` | `0 0% 96.9%` | `var(--neutral-list)` | No |  |
| `--bg-base` | `hsl(var(--background))` | same | Yes |  |
| `--bg-elev` | `hsl(var(--card))` | same | Yes |  |
| `--bg-hover` | `hsl(var(--muted))` | same | Yes |  |
| `--scrollbar-thumb` | `var(--chat-border-strong)` | `hsl(var(--neutral-6))` | Yes |  |
| `--scrollbar-thumb-hover` | `var(--rule-strong)` | same | Yes |  |
| `--agi-ground` | `var(--n-0)` | `var(--n-1000)` | Yes |  |
| `--agi-ground-2` | `var(--n-20)` | `var(--n-900)` | Yes |  |
| `--agi-ground-3` | `var(--n-100)` | `var(--n-850)` | Through `--agi-bg-3` |  |
| `--agi-bg` | `var(--agi-ground)` | same | Yes |  |
| `--agi-bg-2` | `var(--agi-ground-2)` | same | Yes |  |
| `--agi-bg-3` | `var(--agi-ground-3)` | same | Yes |  |
| `--agi-card` | `var(--n-0)` | `var(--n-900)` | Yes |  |
| `--agi-surface-wash` | `var(--n-25)` | `var(--n-900)` | Yes |  |

### Text (globals.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--color-text-primary` | `var(--text-primary)` | same | Yes |  |
| `--color-text-secondary` | `var(--text-secondary)` | same | Yes |  |
| `--color-text-muted` | `var(--text-muted)` | same | Yes |  |
| `--color-action-primary` | `var(--action-primary)` | same | Yes |  |
| `--color-action-primary-foreground` | `var(--action-primary-foreground)` | same | Yes |  |
| `--color-accent-text` | `var(--accent-text)` | same | Yes |  |
| `--color-foreground` | `hsl(var(--foreground))` | same | Yes |  |
| `--color-card-foreground` | `hsl(var(--card-foreground))` | same | Yes |  |
| `--color-popover-foreground` | `hsl(var(--popover-foreground))` | same | Yes |  |
| `--color-primary-foreground` | `hsl(var(--primary-foreground))` | same | Yes |  |
| `--color-secondary-foreground` | `hsl(var(--secondary-foreground))` | same | Yes |  |
| `--color-muted-foreground` | `hsl(var(--muted-foreground))` | same | Yes |  |
| `--color-accent-foreground` | `hsl(var(--accent-foreground))` | same | Yes |  |
| `--color-logo-on-surface` | `hsl(var(--logo-on-surface))` | same | Yes |  |
| `--card-foreground` | `0 0% 9%` | `var(--neutral-fg-1)` | Yes |  |
| `--popover-foreground` | `0 0% 9%` | `var(--neutral-fg-1)` | Through `--color-popover-foreground` |  |
| `--primary-foreground` | `var(--neutral-fg-1)` | `var(--neutral-0)` | Through `--color-primary-foreground` |  |
| `--secondary-foreground` | `0 0% 9%` | `var(--neutral-fg-1)` | Through `--color-secondary-foreground` |  |
| `--muted-foreground` | `0 0% 40%` | `var(--neutral-fg-3)` | Through `--color-muted-foreground` | `215 25% 28%` in `@media (prefers-contrast: more) :root`<br>`210 30% 86%` in `@media (prefers-contrast: more) .dark`<br>`215 25% 28%` in `html[data-contrast='more']`<br>`210 30% 86%` in `html[data-contrast='more'].dark` |
| `--accent-foreground` | `0 0% 9%` | `var(--neutral-fg-1)` | Through `--color-accent-foreground` |  |
| `--sidebar-foreground` | `0 0% 24.7%` | `var(--neutral-fg-2)` | No |  |
| `--sidebar-primary-foreground` | `0 0% 100%` | `0 0% 98%` | No |  |
| `--sidebar-accent-foreground` | `0 0% 9%` | `var(--neutral-fg-1)` | No |  |
| `--chat-accent-on-primary` | `var(--accent-swatch-default-on)` | same | Yes | `var(--accent-swatch-green-on)` in `html[data-accent='green']`<br>`var(--accent-swatch-blue-on)` in `html[data-accent='blue']`<br>`var(--accent-swatch-violet-on)` in `html[data-accent='violet']`<br>`var(--accent-swatch-rose-on)` in `html[data-accent='rose']` |
| `--chat-accent-primary-text` | `var(--accent-swatch-default-text)` | same | Yes | `var(--accent-swatch-green-text)` in `html[data-accent='green']`<br>`var(--accent-swatch-blue-text)` in `html[data-accent='blue']`<br>`var(--accent-swatch-violet-text)` in `html[data-accent='violet']`<br>`var(--accent-swatch-rose-text)` in `html[data-accent='rose']` |
| `--chat-text-secondary` | only as in the last column |  | Yes | `#303030` in `@media (prefers-contrast: more) :root`<br>`#e5e7eb` in `@media (prefers-contrast: more) .dark`<br>`#303030` in `html[data-contrast='more']`<br>`#e5e7eb` in `html[data-contrast='more'].dark` |
| `--agi-ink` | `var(--n-950)` | `var(--n-30)` | Yes |  |
| `--agi-ink-2` | `var(--n-700)` | `var(--n-300)` | Yes |  |
| `--agi-ink-3` | `var(--n-600)` | `var(--n-400)` | Yes |  |
| `--agi-ink-quiet` | `var(--n-600)` | `var(--n-400)` | Yes |  |
| `--agi-button-ink` | `var(--agi-ground)` | same | Yes |  |

### Lines (globals.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--color-rule` | `var(--rule)` | same | Yes |  |
| `--color-border` | `hsl(var(--border))` | same | Yes |  |
| `--sidebar-border` | `var(--border)` | `var(--neutral-5)` | No |  |
| `--settings-border` | `hsl(var(--border))` | same | Yes |  |
| `--border` | only as in the last column |  | Yes | `215 35% 38%` in `@media (prefers-contrast: more) :root`<br>`0 0% 68%` in `@media (prefers-contrast: more) .dark`<br>`215 35% 38%` in `html[data-contrast='more']`<br>`0 0% 68%` in `html[data-contrast='more'].dark` |
| `--chat-border-subtle` | only as in the last column |  | Yes | `rgba(0, 0, 0, 0.45)` in `@media (prefers-contrast: more) :root`<br>`rgba(255, 255, 255, 0.5)` in `@media (prefers-contrast: more) .dark`<br>`rgba(0, 0, 0, 0.45)` in `html[data-contrast='more']`<br>`rgba(255, 255, 255, 0.5)` in `html[data-contrast='more'].dark` |
| `--chat-border-strong` | only as in the last column |  | Yes | `#4a4a4a` in `@media (prefers-contrast: more) :root`<br>`#d1d5db` in `@media (prefers-contrast: more) .dark`<br>`#4a4a4a` in `html[data-contrast='more']`<br>`#d1d5db` in `html[data-contrast='more'].dark` |
| `--agi-rule` | `var(--n-200)` | `var(--n-800)` | Yes |  |
| `--agi-rule-strong` | `var(--n-300)` | `hsl(var(--neutral-6))` | Yes |  |

### Actions and accents (globals.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--color-primary` | `hsl(var(--primary))` | same | Yes |  |
| `--color-secondary` | `hsl(var(--secondary))` | same | Yes |  |
| `--color-accent` | `hsl(var(--accent))` | same | Yes |  |
| `--primary` | `var(--foreground)` | `var(--neutral-fg-1)` | Yes |  |
| `--secondary` | `0 0% 94.5%` | `var(--neutral-3)` | Through `--color-secondary` |  |
| `--accent` | `0 0% 94.5%` | `var(--neutral-3)` | Yes |  |
| `--agent` | `280 60% 50%` | same | Yes |  |
| `--sidebar-primary` | `221.2 83.2% 53.3%` | same | No |  |
| `--sidebar-accent` | `0 0% 94.5%` | `var(--neutral-3)` | No |  |
| `--chat-accent-primary` | `var(--accent-swatch-default)` | same | Yes | `var(--accent-swatch-green)` in `html[data-accent='green']`<br>`var(--accent-swatch-blue)` in `html[data-accent='blue']`<br>`var(--accent-swatch-violet)` in `html[data-accent='violet']`<br>`var(--accent-swatch-rose)` in `html[data-accent='rose']` |
| `--agi-button-bg` | `var(--agi-ink)` | same | Yes |  |
| `--agi-button-bg-hover` | `var(--agi-ink-2)` | same | Yes |  |

### Focus and choice (globals.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--color-focus-ring` | `var(--focus-ring)` | same | Yes |  |
| `--color-ring` | `var(--focus-ring)` | same | Yes |  |
| `--sidebar-ring` | `221.2 83.2% 53.3%` | same | No |  |
| `--chat-focus-ring` | `var(--focus-ring)` | same | Yes |  |
| `--focus-ring` | only as in the last column |  | Yes | `#0052a3` in `@media (prefers-contrast: more) :root`<br>`#80bfff` in `@media (prefers-contrast: more) .dark`<br>`#0052a3` in `html[data-contrast='more']`<br>`#80bfff` in `html[data-contrast='more'].dark` |
| `--agi-choice` | `#2563eb` | `#96b4f5` | Yes |  |
| `--agi-selection-bg` | `rgba(16, 18, 22, 0.14)` | `rgba(255, 255, 255, 0.24)` | Yes |  |
| `--agi-selection-text` | `var(--agi-ink)` | same | Yes |  |

### Status (globals.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--color-danger-text` | `var(--danger-text)` | same | Yes |
| `--color-destructive-text` | `var(--danger-text)` | same | Yes |
| `--color-danger-fill` | `var(--danger-fill)` | same | Yes |
| `--color-danger-on-fill` | `var(--danger-on-fill)` | same | Yes |
| `--color-warning-text` | `var(--warning-text)` | same | Yes |
| `--color-warning-fill` | `var(--warning-fill)` | same | Yes |
| `--color-warning-on-fill` | `var(--warning-on-fill)` | same | Yes |
| `--color-success-text` | `var(--success-text)` | same | Yes |
| `--color-success-fill` | `var(--success-fill)` | same | Yes |
| `--color-success-on-fill` | `var(--success-on-fill)` | same | Yes |
| `--color-info-text` | `var(--info-text)` | same | Yes |
| `--color-info-fill` | `var(--info-fill)` | same | Yes |
| `--color-destructive` | `hsl(var(--destructive))` | same | Yes |
| `--color-destructive-foreground` | `hsl(var(--destructive-foreground))` | same | Yes |
| `--color-danger` | `hsl(var(--destructive-text))` | same | Yes |
| `--color-info` | `hsl(var(--info))` | same | Yes |
| `--destructive` | `0 84.2% 48%` | `0 62.8% 30.6%` | Through `--color-destructive` |
| `--destructive-foreground` | `210 40% 98%` | same | Through `--color-destructive-foreground` |
| `--info` | `217 91% 60%` | same | Through `--color-info` |
| `--settings-destructive` | `hsl(var(--destructive))` | same | Yes |
| `--settings-destructive-foreground` | `hsl(var(--destructive-foreground))` | same | Yes |
| `--settings-destructive-text` | `hsl(var(--destructive-text))` | same | Yes |
| `--agi-error` | `#c2252b` | `#f0888f` | Yes |

### Type (globals.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--font-sans` | `var(--chat-font-sans)` | same | Yes |  |
| `--font-serif` | `var(--chat-font-serif)` | same | No |  |
| `--font-mono` | `var(--chat-font-mono)` | same | Yes |  |
| `--line-height-chat` | `1.6` | same | No |  |
| `--text-1` | `hsl(var(--foreground))` | same | Yes |  |
| `--text-2` | `hsl(var(--foreground) / 0.78)` | same | Yes |  |
| `--text-3` | `hsl(var(--muted-foreground))` | same | Yes |  |
| `--sans` | `var(--font-sans)` | same | Yes |  |
| `--mono` | `var(--font-mono)` | same | Yes |  |
| `--chat-type-body-size` | only as in the last column |  | Yes | `0.9375rem` in `.chat-reading` |
| `--chat-type-body-height` | only as in the last column |  | Yes | `1.6` in `.chat-reading` |
| `--agi-font` | `var(--chat-font-sans)` | same | Yes |  |
| `--agi-font-mono` | `var(--chat-font-mono)` | same | Yes |  |
| `--agi-text-sm` | `0.9375rem` | same | Yes |  |
| `--agi-text-label` | `0.9375rem` | same | Yes |  |
| `--agi-text-md` | `1.0625rem` | same | Yes |  |
| `--agi-text-lg` | `1.1875rem` | same | Yes |  |
| `--agi-text-xl` | `clamp(1.625rem, 1.32rem + 1.3vw, 2.375rem)` | same | Yes |  |
| `--agi-text-2xl` | `clamp(2.25rem, 1.55rem + 3vw, 4rem)` | same | Yes |  |

### Space, widths and heights (globals.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--chat-column-width` | only as in the last column |  | Yes | `46rem` in `.chat-reading` |
| `--chat-column-gutter` | only as in the last column |  | Yes | `1.5rem` in `.chat-reading` |
| `--chat-text-width` | only as in the last column |  | Yes | `42.5rem` in `.chat-reading` |
| `--chat-box-overhang` | only as in the last column |  | Yes | `1rem` in `.chat-reading` |
| `--agi-space-1` | `0.5rem` | same | Yes |  |
| `--agi-space-2` | `1rem` | same | Yes |  |
| `--agi-space-3` | `1.5rem` | same | Yes |  |
| `--agi-space-4` | `2rem` | same | Yes |  |
| `--chat-composer-control-pad-x` | only as in the last column |  | Yes | `0.5rem` in `.chat-composer-container` |
| `--chat-composer-row-inset` | only as in the last column |  | Yes | `calc(var(--chat-box-overhang, 1rem) - var(--chat-composer-control-pad-x))` in `.chat-composer-container` |
| `--agi-window-fold-left` | `10px` | same | Yes | `4px` in `@media (pointer: coarse) :root`<br>`calc(var(--agi-window-traffic-inset) - 4px)` in `html[data-desktop-host^='electron-darwin']`<br>`10px` in `html[data-desktop-host^='electron-darwin'][data-host-full-screen]` |
| `--agi-window-history-width` | `0px` | same | Yes | `64px` in `html[data-host-navigation]` |
| `--agi-window-history-left` | `calc(var(--agi-window-fold-left) + 32px)` | same | Yes | `calc(var(--agi-window-fold-left) + 44px)` in `@media (pointer: coarse) :root`<br>`var(--agi-window-fold-left)` in `html[data-host-navigation]:not(:has([data-sidebar-fold]))` |
| `--agi-window-folded-title` | `calc(var(--agi-window-history-left) + var(--agi-window-history-width) + 40px)` | same | Yes | `calc(var(--agi-window-history-left) + var(--agi-window-history-width) + 52px)` in `@media (pointer: coarse) :root` |
| `--agi-window-buttons-end` | `calc(100vw - env(titlebar-area-x, 0px) - env(titlebar-area-width, 100vw))` | same | Yes |  |
| `--agi-window-zoom` | only as in the last column |  | Yes | `1` in `html[data-desktop-host^='electron-darwin']` |
| `--agi-window-title-strip` | only as in the last column |  | Yes | `calc(var(--chat-window-title-strip) / var(--agi-window-zoom))` in `html[data-desktop-host^='electron-darwin']`<br>`env(titlebar-area-height, 0px)` in `html[data-desktop-host^='electron-win32']` |
| `--agi-window-traffic-inset` | only as in the last column |  | Through `--agi-window-fold-left` | `calc(var(--chat-window-title-strip-inset) / var(--agi-window-zoom))` in `html[data-desktop-host^='electron-darwin']`<br>`calc(16px / var(--agi-window-zoom))` in `html[data-desktop-host^='electron-darwin'][data-host-full-screen]` |
| `--agi-window-title-strip-inset` | only as in the last column |  | Yes | `var(--agi-window-traffic-inset)` in `html[data-desktop-host^='electron-darwin']`<br>`calc(var(--agi-window-history-left) + var(--agi-window-history-width))` in `html[data-host-navigation]` |

### Corners (globals.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--radius` | `var(--corner-field)` | same | Yes |
| `--agi-radius-control` | `var(--corner-field)` | same | Yes |
| `--agi-radius-frame` | `var(--corner-surface)` | same | Yes |

### Shadows (globals.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--blur-2xs` | `2px` | same | No |
| `--blur-xs` | `4px` | same | No |
| `--blur-md` | `12px` | same | No |
| `--blur-lg` | `16px` | same | No |
| `--blur-xl` | `24px` | same | No |
| `--blur-2xl` | `40px` | same | No |
| `--agi-shadow` | `rgba(16, 18, 22, 0.14)` | `rgba(0, 0, 0, 0.5)` | Yes |
| `--agi-shadow-lift` | `var(--elevation-4)` | same | Yes |

### Movement (globals.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--stagger-tight` | `40ms` | same | No |
| `--stagger-loose` | `80ms` | same | No |
| `--animate-accordion-down` | `accordion-down var(--duration-quick) var(--curve-standard)` | same | No |
| `--animate-accordion-up` | `accordion-up var(--duration-quick) var(--curve-exit)` | same | No |
| `--animate-fade-in` | `fade-in var(--duration-quick) var(--curve-standard)` | same | No |
| `--animate-fade-out` | `fade-out var(--duration-quick) var(--curve-exit)` | same | No |
| `--animate-slide-up` | `slide-up var(--duration-moved) var(--curve-standard)` | same | No |
| `--animate-slide-down` | `slide-down var(--duration-moved) var(--curve-standard)` | same | No |
| `--animate-pulse` | `pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite` | same | Yes |
| `--animate-shimmer` | `shimmer 2s infinite` | same | Yes |
| `--agi-dur-fast` | `var(--duration-quick)` | same | Yes |
| `--agi-dur-hover` | `var(--duration-quick)` | same | Yes |
| `--agi-ease-out` | `var(--curve-standard)` | same | Yes |

### Code, diagrams and changes (globals.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--color-diff-added-fill` | `var(--diff-added-fill)` | same | Yes |
| `--color-diff-added-text` | `var(--diff-added-text)` | same | Yes |
| `--color-diff-removed-fill` | `var(--diff-removed-fill)` | same | Yes |
| `--color-diff-removed-text` | `var(--diff-removed-text)` | same | Yes |

### Raw colours (globals.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--accent-swatch-default` | `#2563eb` | same | Yes |
| `--accent-swatch-green` | `#0f7a5e` | `#10a37f` | Yes |
| `--accent-swatch-blue` | `#2563eb` | `#60a5fa` | Yes |
| `--accent-swatch-violet` | `#7c3aed` | `#a78bfa` | Yes |
| `--accent-swatch-rose` | `#e11d48` | `#fb7185` | Yes |
| `--accent-swatch-default-text` | `#2563eb` | `#96b4f5` | Through `--chat-accent-primary-text` |
| `--accent-swatch-green-text` | `#0e755a` | `#10a37f` | Through `--chat-accent-primary-text` |
| `--accent-swatch-blue-text` | `#195aea` | `#60a5fa` | Through `--chat-accent-primary-text` |
| `--accent-swatch-violet-text` | `#7c3aed` | `#a78bfa` | Through `--chat-accent-primary-text` |
| `--accent-swatch-rose-text` | `#ca1a41` | `#fb7185` | Through `--chat-accent-primary-text` |
| `--accent-swatch-default-on` | `#ffffff` | same | Through `--chat-accent-on-primary` |
| `--accent-swatch-green-on` | `#ffffff` | `#1c150b` | Through `--chat-accent-on-primary` |
| `--accent-swatch-blue-on` | `#ffffff` | `#1c150b` | Through `--chat-accent-on-primary` |
| `--accent-swatch-violet-on` | `#ffffff` | `#1c150b` | Through `--chat-accent-on-primary` |
| `--accent-swatch-rose-on` | `#ffffff` | `#1c150b` | Through `--chat-accent-on-primary` |
| `--agi-mark-tone-1` | `#0039f0` | same | Yes |
| `--agi-mark-tone-2` | `#006fc5` | same | Yes |
| `--agi-mark-tone-3` | `#00adfb` | same | Yes |

## The public site

Owner: `apps/web/features/site/styles/tokens.css`. Valid only inside `[data-site]`. `--c-*` are its raw colours, `--s-*` its roles, `--art-*` the colours of its drawn pictures.

### Surfaces (tokens.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--s-paper` | `var(--c-white)` | `var(--c-black)` | Yes | `var(--s-coal)` in `[data-site] .s-coal` |
| `--s-mist` | `var(--c-off-white)` | `var(--c-black-mist)` | Yes | `var(--s-coal-raised)` in `[data-site] .s-coal` |
| `--s-cloud` | `color-mix(in srgb, var(--c-light-grey) 55%, var(--c-white))` | `var(--c-black-chip)` | Yes | `var(--s-coal-raised)` in `[data-site] .s-coal` |
| `--s-square-lit` | `rgb(255 255 255 / 0.62)` | `rgb(255 255 255 / 0.022)` | Yes |  |
| `--s-square-dim` | `rgb(17 24 39 / 0.018)` | `rgb(255 255 255 / 0.012)` | Yes |  |
| `--s-square-here` | `rgb(37 99 235 / 0.16)` | `rgb(255 255 255 / 0.13)` | Yes |  |
| `--s-great` | `#262626` | same | Yes |  |
| `--s-sheet-from` | `#fbf8f0` | `#151514` | Yes |  |
| `--s-sheet-to` | `#f4e7c6` | `#29261f` | Yes |  |
| `--s-card` | `var(--c-white)` | `var(--c-black-card)` | Yes | `var(--c-black-card)` in `[data-site] .s-coal` |
| `--s-chip` | `color-mix(in srgb, var(--c-light-grey) 62%, var(--c-white))` | `var(--c-black-chip)` | Yes | `var(--c-black-chip)` in `[data-site] .s-coal` |
| `--s-coal` | `var(--c-black)` | same | Yes |  |
| `--s-coal-raised` | `var(--c-black-card)` | same | Yes |  |

### Text (tokens.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--s-ink` | `var(--c-near-black)` | `var(--c-off-white)` | Yes | `var(--s-on-coal)` in `[data-site] .s-coal` |
| `--s-text` | `var(--c-dark-grey)` | `color-mix(in srgb, var(--c-medium-grey) 30%, var(--c-light-grey))` | Yes | `var(--s-on-coal-soft)` in `[data-site] .s-coal` |
| `--s-tone` | `color-mix(in srgb, var(--c-medium-grey) 45%, var(--c-dark-grey))` | `var(--c-medium-grey)` | Yes | `var(--c-medium-grey)` in `[data-site] .s-coal` |
| `--s-soft` | `var(--c-dark-grey)` | `color-mix(in srgb, var(--c-medium-grey) 78%, var(--c-light-grey))` | Yes | `var(--s-on-coal-soft)` in `[data-site] .s-coal` |
| `--s-quiet` | `var(--c-medium-grey)` | same | Yes |  |
| `--s-on-blue` | `var(--c-white)` | same | Yes |  |
| `--s-on-solid` | `var(--c-white)` | `var(--c-black)` | Yes | `var(--c-black)` in `[data-site] .s-coal` |
| `--s-on-coal` | `var(--c-off-white)` | same | Yes |  |
| `--s-on-coal-soft` | `color-mix(in srgb, var(--c-medium-grey) 60%, var(--c-light-grey))` | same | Yes |  |

### Lines (tokens.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--s-line` | `var(--c-light-grey)` | `var(--c-black-line)` | Yes | `var(--s-coal-line)` in `[data-site] .s-coal` |
| `--s-line-strong` | `color-mix(in srgb, var(--c-medium-grey) 55%, var(--c-light-grey))` | `var(--c-black-line-strong)` | Yes | `var(--s-coal-line)` in `[data-site] .s-coal` |
| `--s-field` | `color-mix(in srgb, var(--c-dark-grey) 35%, var(--c-medium-grey))` | `color-mix(in srgb, var(--c-medium-grey) 62%, var(--c-dark-grey))` | Yes |  |
| `--s-square-line` | `rgb(17 24 39 / 0.055)` | `rgb(255 255 255 / 0.07)` | Yes |  |
| `--s-blue-line` | `color-mix(in srgb, var(--c-blue) 30%, var(--c-white))` | `color-mix(in srgb, var(--c-blue) 60%, var(--c-black))` | Yes |  |
| `--s-coal-line` | `var(--c-black-line)` | same | Yes |  |

### Actions and accents (tokens.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--s-blue` | `var(--c-blue)` | same | Yes |  |
| `--s-blue-press` | `color-mix(in srgb, var(--c-blue) 82%, var(--c-near-black))` | same | Yes |  |
| `--s-link` | `var(--c-blue)` | `color-mix(in srgb, var(--c-blue) 48%, var(--c-white))` | Yes | `color-mix(in srgb, var(--c-blue) 48%, var(--c-white))` in `[data-site] .s-coal` |
| `--s-mark` | `var(--c-blue)` | `color-mix(in srgb, var(--c-blue) 72%, var(--c-white))` | Yes | `color-mix(in srgb, var(--c-blue) 72%, var(--c-white))` in `[data-site] .s-coal` |
| `--s-blue-wash` | `color-mix(in srgb, var(--c-blue) 7%, var(--c-white))` | `color-mix(in srgb, var(--c-blue) 20%, var(--c-black))` | Yes |  |
| `--s-solid` | `var(--c-near-black)` | `var(--c-off-white)` | Yes | `var(--c-white)` in `[data-site] .s-coal` |
| `--s-solid-press` | `var(--c-dark-grey)` | `var(--c-light-grey)` | Yes | `var(--c-light-grey)` in `[data-site] .s-coal` |

### Status (tokens.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--s-danger` | `#b91c1c` | `#fca5a5` | Yes | `#fca5a5` in `[data-site] .s-coal` |

### Type (tokens.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--s-display` | `var(--font-mona, 'Mona Sans'), system-ui, sans-serif` | same | Yes |
| `--s-body` | `var(--font-mona, 'Mona Sans'), system-ui, sans-serif` | same | Yes |
| `--s-code` | `var(--font-mona-mono, ui-monospace), ui-monospace, monospace` | same | Yes |
| `--s-t-hero` | `clamp(2.375rem, 1.5rem + 3.1vw, 4.125rem)` | same | Yes |
| `--s-t-1` | `clamp(1.875rem, 1.35rem + 1.75vw, 2.875rem)` | same | Yes |
| `--s-t-2` | `clamp(1.5rem, 1.2rem + 1vw, 2.125rem)` | same | Yes |
| `--s-t-3` | `clamp(1.0625rem, 1rem + 0.25vw, 1.1875rem)` | same | Yes |
| `--s-t-lead` | `clamp(1.0625rem, 1rem + 0.25vw, 1.1875rem)` | same | Yes |
| `--s-t-body` | `1rem` | same | Yes |
| `--s-t-small` | `0.9375rem` | same | Yes |
| `--s-t-tiny` | `0.8125rem` | same | Yes |
| `--s-t-micro` | `0.75rem` | same | Yes |
| `--s-t-note` | `0.875rem` | same | Yes |
| `--s-t-17` | `1.0625rem` | same | Yes |
| `--s-t-18` | `1.125rem` | same | Yes |
| `--s-t-19` | `1.1875rem` | same | Yes |
| `--s-t-20` | `1.25rem` | same | Yes |
| `--s-t-22` | `1.375rem` | same | Yes |
| `--s-t-24` | `1.5rem` | same | Yes |
| `--s-t-28` | `1.75rem` | same | Yes |
| `--s-t-34` | `2.125rem` | same | Yes |
| `--s-t-40` | `2.5rem` | same | Yes |
| `--s-t-48` | `3rem` | same | Yes |
| `--s-t-to-100` | `clamp(2.75rem, 1.35rem + 5.9vw, 6.25rem)` | same | Yes |
| `--s-t-to-100-2` | `clamp(3rem, 1.6rem + 5.6vw, 6.25rem)` | same | Yes |
| `--s-t-to-104` | `clamp(3.25rem, 1.9rem + 5.6vw, 6.5rem)` | same | Yes |
| `--s-t-to-15` | `clamp(0.8125rem, 0.56rem + 0.5cqi, 0.9375rem)` | same | Yes |
| `--s-t-to-15-2` | `clamp(0.8125rem, 0.7rem + 0.4vw, 0.9375rem)` | same | Yes |
| `--s-t-to-17` | `clamp(0.875rem, 0.8rem + 0.3vw, 1.0625rem)` | same | Yes |
| `--s-t-to-21` | `clamp(0.875rem, 0.7rem + 0.62vw, 1.3125rem)` | same | Yes |
| `--s-t-to-22` | `clamp(0.9375rem, 0.7rem + 0.9vw, 1.375rem)` | same | Yes |
| `--s-t-to-23` | `clamp(1.1875rem, 1.05rem + 0.5vw, 1.4375rem)` | same | Yes |
| `--s-t-to-23-2` | `clamp(1.125rem, 1rem + 0.5vw, 1.4375rem)` | same | Yes |
| `--s-t-to-26` | `clamp(1.25rem, 1.1rem + 0.7vw, 1.625rem)` | same | Yes |
| `--s-t-to-26-2` | `clamp(1.125rem, 0.9rem + 0.9vw, 1.625rem)` | same | Yes |
| `--s-t-to-26-3` | `clamp(1.125rem, 0.9rem + 1vw, 1.625rem)` | same | Yes |
| `--s-t-to-28` | `clamp(1.5rem, 1.35rem + 0.6vw, 1.75rem)` | same | Yes |
| `--s-t-to-28-2` | `clamp(1.375rem, 1.2rem + 0.6vw, 1.75rem)` | same | Yes |
| `--s-t-to-32` | `clamp(1.5rem, 1.25rem + 0.9vw, 2rem)` | same | Yes |
| `--s-t-to-32-2` | `clamp(1.5rem, 1.1rem + 1.4vw, 2rem)` | same | Yes |
| `--s-t-to-32-3` | `clamp(1.125rem, 0.9rem + 1.2vw, 2rem)` | same | Yes |
| `--s-t-to-38` | `clamp(2rem, 1.3rem + 1vw, 2.375rem)` | same | Yes |
| `--s-t-to-42` | `clamp(1.25rem, 0.7rem + 2.3vw, 2.625rem)` | same | Yes |
| `--s-t-to-48` | `clamp(1.5rem, 1rem + 2.1vw, 3rem)` | same | Yes |
| `--s-t-to-52` | `clamp(2.375rem, 1.6rem + 2vw, 3.25rem)` | same | Yes |
| `--s-t-to-52-2` | `clamp(2rem, 1.2rem + 2.6vw, 3.25rem)` | same | Yes |
| `--s-t-to-52-3` | `clamp(2.25rem, 1.6rem + 1.8vw, 3.25rem)` | same | Yes |
| `--s-t-to-56` | `clamp(2.25rem, 1.6rem + 2.4vw, 3.5rem)` | same | Yes |
| `--s-t-to-56-2` | `clamp(2rem, 1.2rem + 2.6vw, 3.5rem)` | same | Yes |
| `--s-t-to-58` | `clamp(2.25rem, 1.4rem + 2.7vw, 3.625rem)` | same | Yes |
| `--s-t-to-hero` | `clamp(2rem, 0.9rem + 5vw, var(--s-t-hero))` | same | Yes |
| `--s-t-box-11-85` | `11.85cqi` | same | Yes |
| `--s-t-of-46` | `0.46em` | same | Yes |
| `--s-t-of-5` | `0.5em` | same | Yes |
| `--s-t-of-56` | `0.56em` | same | Yes |
| `--s-t-of-6` | `0.6em` | same | Yes |
| `--s-t-of-8` | `0.8em` | same | Yes |
| `--s-t-of-86` | `0.86em` | same | Yes |
| `--s-t-of-875` | `0.875em` | same | Yes |
| `--s-t-of-9` | `0.9em` | same | Yes |
| `--s-t-of-1` | `1em` | same | Yes |
| `--s-t-of-at-least-body` | `max(1em, 1rem)` | same | Yes |
| `--s-t-of-at-most-small` | `min(1em, 0.9375rem)` | same | Yes |
| `--s-t-print-10-5` | `10.5pt` | same | Yes |
| `--s-t-print-13` | `13pt` | same | Yes |
| `--s-t-print-24` | `24pt` | same | Yes |

### Space, widths and heights (tokens.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--s-gutter` | `clamp(1.25rem, 0.5rem + 3.4vw, 3.5rem)` | same | Yes |
| `--s-measure` | `38rem` | same | Yes |
| `--s-wide` | `74rem` | same | Yes |
| `--s-full` | `84rem` | same | Yes |
| `--s-chapter` | `clamp(4.5rem, 3.2rem + 4.6vw, 8rem)` | same | Yes |
| `--s-beat` | `clamp(2rem, 1.6rem + 1.6vw, 3.25rem)` | same | Yes |
| `--s-bar-gap` | `0.75rem` | same | Yes |
| `--s-bar` | `3.5rem` | same | Yes |
| `--s-header` | `calc(var(--s-bar) + 2 * var(--s-bar-gap))` | same | Yes |

### Corners (tokens.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--s-r-small` | `6px` | same | Yes |
| `--s-r-control` | `10px` | same | Yes |
| `--s-r-window` | `14px` | same | Yes |
| `--s-r-box` | `18px` | same | Yes |

### Shadows (tokens.css)

| Token | Light | Dark | Used | Other values |
| --- | --- | --- | --- | --- |
| `--s-press-edge` | `inset 0 1px 0 rgb(255 255 255 / 0.2), 0 1px 2px rgb(17 24 39 / 0.22)` | same | Yes |  |
| `--s-lift-window` | `0 1px 2px rgb(17 24 39 / 0.05), 0 16px 32px -16px rgb(17 24 39 / 0.14), 0 56px 112px -56px rgb(17 24 39 / 0.34)` | `0 0 0 1px rgb(255 255 255 / 0.13), 0 56px 112px -48px rgb(0 0 0 / 0.85)` | Yes |  |
| `--s-lift-panel` | `0 1px 2px rgb(17 24 39 / 0.05), 0 24px 48px -24px rgb(17 24 39 / 0.22)` | `0 0 0 1px rgb(255 255 255 / 0.06), 0 24px 48px -20px rgb(0 0 0 / 0.7)` | Yes |  |
| `--s-lift-card` | `0 0 0 1px rgb(17 24 39 / 0.055), 0 1px 1px rgb(17 24 39 / 0.03), 0 22px 36px -14px rgb(17 24 39 / 0.09)` | `inset 0 0 0 1px rgb(255 255 255 / 0.07), inset 0 1px 0 rgb(255 255 255 / 0.06), 0 24px 40px -18px rgb(0 0 0 / 0.6)` | Yes | `inset 0 0 0 1px rgb(255 255 255 / 0.07), inset 0 1px 0 rgb(255 255 255 / 0.06), 0 24px 40px -18px rgb(0 0 0 / 0.6)` in `[data-site] .s-coal` |
| `--s-lift-card-near` | `0 0 0 1px rgb(17 24 39 / 0.09), 0 2px 3px rgb(17 24 39 / 0.04), 0 30px 48px -16px rgb(17 24 39 / 0.16)` | `inset 0 0 0 1px rgb(255 255 255 / 0.13), inset 0 1px 0 rgb(255 255 255 / 0.1), 0 32px 52px -18px rgb(0 0 0 / 0.75)` | Yes | `inset 0 0 0 1px rgb(255 255 255 / 0.13), inset 0 1px 0 rgb(255 255 255 / 0.1), 0 32px 52px -18px rgb(0 0 0 / 0.75)` in `[data-site] .s-coal` |
| `--s-lift-key` | `0 0 0 1px rgb(17 24 39 / 0.05), 0 1px 3px rgb(17 24 39 / 0.12)` | `inset 0 0 0 1px rgb(255 255 255 / 0.08), 0 1px 3px rgb(0 0 0 / 0.5)` | Yes | `inset 0 0 0 1px rgb(255 255 255 / 0.08), 0 1px 3px rgb(0 0 0 / 0.5)` in `[data-site] .s-coal` |
| `--s-lift-chip` | `0 1px 2px rgb(17 24 39 / 0.06)` | same | Yes |  |
| `--s-ring-sheet` | `0 0 0 1px rgb(17 24 39 / 0.05)` | same | Yes |  |

### Movement (tokens.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--s-quick` | `140ms` | same | Yes |
| `--s-move` | `280ms` | same | Yes |
| `--s-enter` | `720ms` | same | Yes |
| `--s-out` | `cubic-bezier(0.16, 1, 0.3, 1)` | same | Yes |
| `--s-in-out` | `cubic-bezier(0.65, 0, 0.35, 1)` | same | Yes |

### Code, diagrams and changes (tokens.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--s-diff-in` | `rgb(40 200 64 / 0.13)` | same | Yes |
| `--s-diff-out` | `rgb(255 95 87 / 0.13)` | same | Yes |

### Logo and mark (tokens.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--s-light-close` | `#ff5f57` | same | Yes |
| `--s-light-minimise` | `#febc2e` | same | Yes |
| `--s-light-zoom` | `#28c840` | same | Yes |

### Raw colours (tokens.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--c-white` | `#ffffff` | same | Yes |
| `--c-off-white` | `#f8fafc` | same | Through `--s-ink` |
| `--c-light-grey` | `#e5e7eb` | same | Through `--s-chip` |
| `--c-medium-grey` | `#9ca3af` | same | Yes |
| `--c-dark-grey` | `#374151` | same | Yes |
| `--c-near-black` | `#111827` | same | Yes |
| `--c-blue` | `#2563eb` | same | Yes |
| `--c-black` | `#000000` | same | Yes |
| `--c-black-mist` | `#070707` | same | Through `--s-mist` |
| `--c-black-card` | `#0f0f0f` | same | Yes |
| `--c-black-chip` | `#212121` | same | Yes |
| `--c-black-line` | `#242424` | same | Through `--s-coal-line` |
| `--c-black-line-strong` | `#3a3a3a` | same | Yes |
| `--c-middle` | `#7f7f7f` | same | Yes |

### Colours of the drawn pictures (tokens.css)

| Token | Light | Dark | Used |
| --- | --- | --- | --- |
| `--art-day-sky` | `#dcebf7` | same | Yes |
| `--art-day-glow` | `#f3e3bf` | same | Yes |
| `--art-day-far` | `#a9c3cf` | same | Yes |
| `--art-day-near` | `#6f9a92` | same | Yes |
| `--art-day-water` | `#7fb0c8` | same | Yes |
| `--art-day-band` | `#a3cadb` | same | Yes |
| `--art-day-deep` | `#5b93b0` | same | Yes |
| `--art-day-boat` | `#ffffff` | same | Yes |
| `--art-day-fold` | `#cfdbe4` | same | Yes |
| `--art-day-sail` | `#eef4f8` | same | Yes |
| `--art-day-reed` | `#2f5d57` | same | Yes |
| `--art-day-sun` | `#f2b84b` | same | Yes |
| `--art-dusk-sky` | `#fcd9bd` | same | Yes |
| `--art-dusk-glow` | `#fbbf8f` | same | Yes |
| `--art-dusk-far` | `#c98b8b` | same | Yes |
| `--art-dusk-near` | `#8c5a73` | same | Yes |
| `--art-dusk-water` | `#5b6fa0` | same | Yes |
| `--art-dusk-band` | `#7587b5` | same | Yes |
| `--art-dusk-deep` | `#43568a` | same | Yes |
| `--art-dusk-boat` | `#e4572e` | same | Yes |
| `--art-dusk-fold` | `#b93c1a` | same | Yes |
| `--art-dusk-sail` | `#ff7f51` | same | Yes |
| `--art-dusk-reed` | `#3b2f4a` | same | Yes |
| `--art-dusk-sun` | `#f25f3a` | same | Yes |
| `--art-moon` | `#f8f5e6` | same | Yes |
| `--art-film-wall` | `#24324a` | same | Yes |
| `--art-film-brick` | `#2d3d59` | same | Yes |
| `--art-film-lamp` | `#f3c969` | same | Yes |
| `--art-film-rain` | `#8fb3d9` | same | Yes |
| `--art-film-ledge` | `#7d8ea6` | same | Yes |
| `--art-film-stream` | `#3f78b5` | same | Yes |
| `--art-film-sail` | `#e3ebf3` | same | Yes |
| `--art-film-sail-shade` | `#b9c8d8` | same | Yes |
| `--art-film-boat` | `#ffffff` | same | Yes |
| `--art-film-boat-shade` | `#cbd8e5` | same | Yes |
| `--art-film-wave` | `#5c97d1` | same | Yes |
| `--art-film-kerb` | `#5f6f86` | same | Yes |
| `--art-film-kerb-edge` | `#a9b7c9` | same | Yes |
| `--art-photo-sky` | `#dbeafe` | same | Yes |
| `--art-photo-sun` | `#f59e0b` | same | Yes |
| `--art-photo-hill` | `var(--c-blue)` | same | Yes |
| `--art-photo-hill-far` | `#1e3a8a` | same | Yes |
| `--art-stay-page` | `#ffffff` | same | Yes |
| `--art-stay-ink` | `#16202e` | same | Yes |
| `--art-stay-soft` | `#56606f` | same | Yes |
| `--art-stay-line` | `#e1e5eb` | same | Yes |
| `--art-stay-deep` | `#0b4f5c` | same | Yes |
| `--art-stay-warm` | `#d8492f` | same | Yes |
| `--art-stay-sun` | `#f8a66a` | same | Yes |
| `--art-stay-clay` | `#e4573d` | same | Yes |
| `--art-stay-free` | `#0b6b5c` | same | Yes |
| `--art-stay-veil` | `rgb(255 255 255 / 0.92)` | same | Yes |
| `--art-stay-shade` | `rgb(16 32 48 / 0.4)` | same | Yes |

## Tokens of single components

Custom properties a component sets for itself. They are not design tokens: another component does not read them, and their values are in the file named here. A name in bold is a token of the tables above that the component gives another value inside itself.

| Style sheet | Custom properties |
| --- | --- |
| `apps/web/features/auth/auth.css` | **`--accent-text`**, **`--auth-field-line`**, **`--auth-primary-fill`**, **`--auth-primary-fill-hover`**, **`--auth-primary-on-fill`**, **`--auth-provider-fill`**, **`--auth-provider-fill-hover`**, **`--color-accent-text`**, **`--color-danger-text`**, **`--color-rule`**, **`--color-surface-elevated`**, **`--color-text-muted`**, **`--color-text-primary`**, **`--color-text-secondary`**, **`--danger-text`**, **`--focus-ring`**, **`--rule`**, **`--surface-elevated`**, **`--text-muted`**, **`--text-primary`**, **`--text-secondary`** |
| `apps/web/features/code/components/LocalSimulatorPane.module.css` | `--bezel` |
| `apps/web/features/docs/docs.css` | `--dx-content`, `--dx-side`, `--dx-t-block`, `--dx-t-body`, `--dx-t-code`, `--dx-t-h2`, `--dx-t-h3`, `--dx-t-inline`, `--dx-t-nav`, `--dx-t-part`, `--dx-t-shelf`, `--dx-t-title`, `--dx-toc`, `--dx-touch`, **`--s-card`**, **`--s-chip`**, **`--s-coal`**, **`--s-coal-line`**, **`--s-ink`**, **`--s-line`**, **`--s-link`**, **`--s-mist`**, **`--s-on-coal`**, **`--s-on-coal-soft`**, **`--s-paper`**, **`--s-soft`**, **`--s-text`** |
| `apps/web/features/marketing/components/app-preview/app-preview.css` | `--agi-app-text-body`, `--agi-app-text-display`, `--agi-app-tui-accent`, `--picture-text`, `--u` |
| `apps/web/features/marketing/components/app-preview/scene-preview.css` | `--agi-scene-text-heading`, `--agi-scene-text-meta`, `--agi-scene-text-reading`, `--u` |
| `apps/web/features/marketing/components/app-preview/work-scene-preview.css` | `--u` |
| `apps/web/features/marketing/components/scenes/ImageScene.css` | `--agi-image-text-xs`, `--u` |
| `apps/web/features/marketing/components/scenes/VideoScene.css` | `--agi-video-text-compact`, `--agi-video-text-sm`, `--agi-video-text-xs`, `--u` |
| `apps/web/features/marketing/components/scenes/VoiceScene.css` | `--agi-voice-text-base`, `--agi-voice-text-sm`, `--u` |
| `apps/web/features/site/apps/chrome/chrome-window.module.css` | `--app-h`, `--app-w`, `--picture-text` |
| `apps/web/features/site/apps/chrome/shot-shelf.module.css` | `--edge`, `--slide` |
| `apps/web/features/site/apps/mobile/phone-tour.module.css` | `--picture-text`, `--screen` |
| `apps/web/features/site/apps/web/browser-tabs.module.css` | `--tab-h` |
| `apps/web/features/site/apps/web/web.module.css` | `--app-content-scale`, `--app-h`, `--app-w` |
| `apps/web/features/site/company/contact.module.css` | `--edge`, `--s-rise` |
| `apps/web/features/site/company/founder.module.css` | `--edge` |
| `apps/web/features/site/company/lost-window.module.css` | `--s-rise` |
| `apps/web/features/site/company/maker-board.module.css` | `--columns`, `--rows` |
| `apps/web/features/site/company/press.module.css` | `--s-rise` |
| `apps/web/features/site/components/site-header.module.css` | `--shift` |
| `apps/web/features/site/components/squares.module.css` | `--dim`, `--lit`, `--q` |
| `apps/web/features/site/components/window.css` | **`--agi-shadow`**, **`--agi-shadow-lift`**, `--app-h`, `--app-w`, `--picture-text` |
| `apps/web/features/site/developers/cli/cli.module.css` | `--term-accent`, `--term-soft` |
| `apps/web/features/site/developers/cli/help-desk.module.css` | `--s-rise` |
| `apps/web/features/site/developers/code/run-strip.module.css` | `--edge`, `--frame` |
| `apps/web/features/site/developers/editor-scene.module.css` | `--app-h`, `--app-w`, `--picture-text` |
| `apps/web/features/site/developers/term.module.css` | `--term-accent`, `--term-line`, `--term-row`, `--term-size`, `--term-soft` |
| `apps/web/features/site/developers/vscode/context-chips.module.css` | `--s-rise` |
| `apps/web/features/site/developers/vscode/slash-stage.module.css` | `--s-rise` |
| `apps/web/features/site/entry/entry.module.css` | `--place` |
| `apps/web/features/site/entry/ticket.module.css` | `--notch`, `--track` |
| `apps/web/features/site/features/ai-chat.module.css` | `--picture-text`, `--piece-scale` |
| `apps/web/features/site/features/boxes.module.css` | `--tile` |
| `apps/web/features/site/features/deep-research.module.css` | `--picture-text`, `--piece-scale` |
| `apps/web/features/site/features/kit.module.css` | `--agi-app-text-body`, `--agi-image-text-xs`, `--agi-scene-text-heading`, `--agi-scene-text-meta`, `--agi-scene-text-reading`, `--agi-video-text-compact`, `--agi-video-text-sm`, `--agi-video-text-xs`, `--agi-voice-text-base`, `--agi-voice-text-sm`, `--app-content-w`, `--picture-text`, `--u` |
| `apps/web/features/site/features/projects.module.css` | `--drop`, `--from` |
| `apps/web/features/site/home/home-story.module.css` | `--frame-width`, **`--s-lift-window`**, `--stage-height` |
| `apps/web/features/site/home/live-window.module.css` | `--app-h`, `--app-w`, `--mark-size`, `--picture-text` |
| `apps/web/features/site/home/model-index.module.css` | `--mark-size` |
| `apps/web/features/site/models/compare.module.css` | `--s-rise` |
| `apps/web/features/site/models/cost-calculator.module.css` | **`--s-paper`** |
| `apps/web/features/site/models/model-table.module.css` | `--cells`, `--tier` |
| `apps/web/features/site/organisations/claim-ledger.module.css` | `--row` |
| `apps/web/features/site/organisations/connect-board.module.css` | `--tile` |
| `apps/web/features/site/organisations/connector-thread.module.css` | `--app-h`, `--app-w` |
| `apps/web/features/site/organisations/connectors.module.css` | `--tile` |
| `apps/web/features/site/organisations/console.module.css` | `--app-w`, `--picture-text` |
| `apps/web/features/site/organisations/directory.module.css` | `--tile` |
| `apps/web/features/site/organisations/sales-letter.module.css` | `--desk` |
| `apps/web/features/site/organisations/seats.module.css` | `--app-w`, `--picture-text` |
| `apps/web/features/site/pricing/plan-comparison.module.css` | `--columns`, `--value`, `--value-mark`, `--value-weight` |
| `apps/web/features/site/pricing/pricing.module.css` | `--follow`, `--plan-gap`, `--plan-inset`, **`--s-paper`**, `--s-rise`, `--value`, `--value-mark`, `--value-weight` |
| `apps/web/features/site/reading/faq.module.css` | `--tile` |
| `apps/web/features/site/reading/paper-contents.module.css` | `--fade` |
| `apps/web/features/site/reading/paper.module.css` | `--between`, `--margin`, `--rail`, **`--s-card`**, **`--s-ink`**, **`--s-line`**, **`--s-link`**, **`--s-mist`**, **`--s-soft`**, **`--s-text`** |
| `apps/web/features/site/styles/base.css` | `--picture-text`, `--s-rise` |
| `apps/web/features/site/styles/surfaces.css` | `--s-box-inset` |
| `apps/web/features/site/use-cases/use-cases.module.css` | `--panel` |
| `apps/web/features/support/components/Messenger.module.css` | `--msg-card`, `--msg-consent`, `--msg-dur`, `--msg-ease`, `--msg-edge`, `--msg-error`, `--msg-fill`, `--msg-fill-hover`, `--msg-focus`, `--msg-ground`, `--msg-ink`, `--msg-ink-2`, `--msg-ink-quiet`, `--msg-launcher`, `--msg-on-fill`, `--msg-raised`, `--msg-rule`, `--msg-rule-strong`, `--msg-shadow`, `--msg-soft` |

## Unused, repeated and overridden tokens

### Nothing reads these

- `packages/ui/design-tokens/src/foundation.css`: `--hue-terminal-light-black`, `--hue-terminal-light-red`, `--hue-terminal-light-green`, `--hue-terminal-light-yellow`, `--hue-terminal-light-blue`, `--hue-terminal-light-magenta`, `--hue-terminal-light-cyan`, `--hue-terminal-light-white`, `--hue-terminal-light-bright-black`, `--hue-terminal-light-bright-red`, `--hue-terminal-light-bright-green`, `--hue-terminal-light-bright-yellow`, `--hue-terminal-light-bright-blue`, `--hue-terminal-light-bright-magenta`, `--hue-terminal-light-bright-cyan`, `--hue-terminal-light-bright-white`, `--hue-terminal-dark-black`, `--hue-terminal-dark-red`, `--hue-terminal-dark-green`, `--hue-terminal-dark-yellow`, `--hue-terminal-dark-blue`, `--hue-terminal-dark-magenta`, `--hue-terminal-dark-cyan`, `--hue-terminal-dark-white`, `--hue-terminal-dark-bright-black`, `--hue-terminal-dark-bright-red`, `--hue-terminal-dark-bright-green`, `--hue-terminal-dark-bright-yellow`, `--hue-terminal-dark-bright-blue`, `--hue-terminal-dark-bright-magenta`, `--hue-terminal-dark-bright-cyan`, `--hue-terminal-dark-bright-white`, `--terminal-ansi-black`, `--terminal-ansi-red`, `--terminal-ansi-green`, `--terminal-ansi-yellow`, `--terminal-ansi-blue`, `--terminal-ansi-magenta`, `--terminal-ansi-cyan`, `--terminal-ansi-white`, `--terminal-ansi-bright-black`, `--terminal-ansi-bright-red`, `--terminal-ansi-bright-green`, `--terminal-ansi-bright-yellow`, `--terminal-ansi-bright-blue`, `--terminal-ansi-bright-magenta`, `--terminal-ansi-bright-cyan`, `--terminal-ansi-bright-white`, `--n-50`, `--n-500`, `--neutral-2`, `--surface-raised`, `--surface-raised-hover`, `--text-inverse`, `--rule-subtle`, `--surface-selected`, `--space-8`, `--space-9`, `--space-10`, `--measure-wide`, `--z-behind-far`, `--z-navigation-sticky`, `--curve-exit`, `--curve-spring`, `--elevation-1`, `--type-body-tracking`, `--type-body-small-weight`, `--type-body-small-tracking`, `--type-label-weight`, `--type-label-tracking`, `--type-code-weight`, `--type-code-tracking`.
- `packages/ui/design-tokens/src/chat.css`: `--chat-font-serif`, `--chat-font-display`.
- `packages/ui/design-tokens/src/tailwind.css`: `--container-reading`, `--container-wide`, `--radius-3xl`, `--radius-pill`, `--spacing-space-2`, `--spacing-space-3`, `--shadow-e1`, `--ease-exit`, `--ease-spring`.
- `apps/web/app/globals.css`: `--font-serif`, `--line-height-chat`, `--stagger-tight`, `--stagger-loose`, `--animate-accordion-down`, `--animate-accordion-up`, `--animate-fade-in`, `--animate-fade-out`, `--animate-slide-up`, `--animate-slide-down`, `--blur-2xs`, `--blur-xs`, `--blur-md`, `--blur-lg`, `--blur-xl`, `--blur-2xl`, `--sidebar-background`, `--sidebar-foreground`, `--sidebar-primary`, `--sidebar-primary-foreground`, `--sidebar-accent`, `--sidebar-accent-foreground`, `--sidebar-border`, `--sidebar-ring`.
- `apps/web/features/site/styles/tokens.css`: none.

### Read by other apps and not by the web

- `packages/ui/design-tokens/src/foundation.css`: `--hue-cream-50`, `--hue-cream-100`, `--hue-cream-200`, `--hue-charcoal-700`, `--hue-charcoal-800`, `--hue-charcoal-900`, `--hue-terra-cotta`, `--hue-terra-cotta-50`, `--hue-terra-cotta-100`, `--hue-terra-cotta-200`, `--hue-terra-cotta-300`, `--hue-terra-cotta-400`, `--hue-terra-cotta-500`, `--hue-terra-cotta-600`, `--hue-terra-cotta-700`, `--hue-terra-cotta-800`, `--hue-terra-cotta-900`, `--hue-warm-peach`, `--hue-warm-peach-50`, `--hue-warm-peach-100`, `--hue-warm-peach-200`, `--hue-warm-peach-300`, `--hue-warm-peach-400`, `--hue-warm-peach-500`, `--hue-warm-peach-600`, `--hue-warm-peach-700`, `--hue-warm-peach-800`, `--hue-warm-peach-900`, `--hue-teal-50`, `--hue-teal-100`, `--hue-teal-200`, `--hue-teal-300`, `--hue-teal-400`, `--hue-teal-500`, `--hue-teal-600`, `--hue-teal-700`, `--hue-teal-800`, `--hue-teal-900`, `--hue-agent-thinking`, `--hue-agent-active`, `--hue-agent-success`, `--hue-agent-error`, `--hue-agent-warning`, `--accent-fill`, `--accent-on-fill`, `--info-on-fill`, `--stroke-hairline`, `--type-body-height`, `--type-body-small-height`, `--type-label-size`, `--type-label-height`, `--type-code-size`, `--type-code-height`.
- `packages/ui/design-tokens/src/chat.css`: `--chat-accent-primary-contrast`, `--chat-accent-secondary-soft`.
- `packages/ui/design-tokens/src/tailwind.css`: none.
- `apps/web/app/globals.css`: none.
- `apps/web/features/site/styles/tokens.css`: none.

### The same value written more than once

Tokens of one file and one role whose written value is equal in both themes. Two roles may agree today and part tomorrow, so an entry here is a question, not a fault.

- foundation.css, terminal colours: `--hue-terminal-light-black`, `--hue-terminal-dark-black` are `#000000`.
- foundation.css, terminal colours: `--hue-terminal-light-red`, `--hue-terminal-light-bright-red`, `--hue-terminal-dark-red` are `#cd3131`.
- foundation.css, terminal colours: `--hue-terminal-light-blue`, `--hue-terminal-light-bright-blue` are `#0451a5`.
- foundation.css, terminal colours: `--hue-terminal-light-magenta`, `--hue-terminal-light-bright-magenta` are `#bc05bc`.
- foundation.css, terminal colours: `--hue-terminal-light-cyan`, `--hue-terminal-light-bright-cyan` are `#0598bc`.
- foundation.css, terminal colours: `--hue-terminal-light-bright-black`, `--hue-terminal-dark-bright-black` are `#666666`.
- foundation.css, terminal colours: `--hue-terminal-dark-white`, `--hue-terminal-dark-bright-white` are `#e5e5e5`.
- foundation.css, raw colours: `--n-0`, `--hue-warm-peach-50` are `#ffffff`.
- foundation.css, raw colours: `--n-20`, `--n-50` are `#f7f7f7`.
- foundation.css, raw colours: `--n-1000`, `--hue-teal-900` are `#000000`.
- foundation.css, raw colours: `--hue-terra-cotta`, `--hue-terra-cotta-500` are `#da7756`.
- foundation.css, raw colours: `--hue-warm-peach`, `--hue-warm-peach-500` are `#f5c1a9`.
- foundation.css, raw colours: `--hue-teal`, `--hue-teal-500` are `#21808d`.
- foundation.css, text: `--scrim-on-fill`, `--plate-on-fill-inverse` are `#ffffff`.
- foundation.css, type: `--type-display-weight`, `--type-h1-weight`, `--type-h2-weight`, `--type-h3-weight`, `--type-h4-weight`, `--type-h5-weight` are `600`.
- foundation.css, type: `--type-h2-height`, `--type-label-height` are `1.3`.
- foundation.css, type: `--type-h3-height`, `--type-metadata-height` are `1.35`.
- foundation.css, type: `--type-h4-size`, `--type-body-size` are `1rem`.
- foundation.css, type: `--type-h4-height`, `--type-h5-height`, `--type-caption-height` are `1.4`.
- foundation.css, type: `--type-h4-tracking`, `--type-h5-tracking`, `--type-body-tracking`, `--type-body-small-tracking`, `--type-label-tracking`, `--type-code-tracking` are `0`.
- foundation.css, type: `--type-h5-size`, `--type-body-small-size`, `--type-label-size` are `0.875rem`.
- foundation.css, type: `--type-body-weight`, `--type-body-small-weight`, `--type-caption-weight`, `--type-code-weight` are `400`.
- foundation.css, type: `--type-label-weight`, `--type-metadata-weight` are `500`.
- foundation.css, type: `--type-caption-size`, `--type-metadata-size` are `0.75rem`.
- globals.css, raw colours: `--accent-swatch-violet`, `--accent-swatch-violet-text` are `#7c3aed` light, `#a78bfa` dark.
- globals.css, raw colours: `--accent-swatch-green-on`, `--accent-swatch-blue-on`, `--accent-swatch-violet-on`, `--accent-swatch-rose-on` are `#ffffff` light, `#1c150b` dark.
- globals.css, type: `--agi-text-sm`, `--agi-text-label` are `0.9375rem`.
- tokens.css, colours of the drawn pictures: `--art-day-boat`, `--art-film-boat`, `--art-stay-page` are `#ffffff`.
- tokens.css, type: `--s-t-3`, `--s-t-lead` are `clamp(1.0625rem, 1rem + 0.25vw, 1.1875rem)`.

### One name, more than one owner

The web loads these files in the order of the table at the top, so the later one decides on its pages. The values are in the tables above.

| Token | Given a value in |
| --- | --- |
| `--border` | `packages/ui/design-tokens/src/foundation.css`, `apps/web/app/globals.css` |
| `--focus-ring` | `packages/ui/design-tokens/src/foundation.css`, `apps/web/app/globals.css` |
| `--chat-type-body-size` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
| `--chat-type-body-height` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
| `--chat-text-secondary` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
| `--chat-border-strong` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
| `--chat-border-subtle` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
| `--chat-accent-primary` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
| `--chat-accent-on-primary` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
| `--chat-accent-primary-text` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
| `--chat-focus-ring` | `packages/ui/design-tokens/src/chat.css`, `apps/web/app/globals.css` |
