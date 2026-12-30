<!-- GENERATED FILE, do not edit.
     Source: packages/ui/design-tokens/src/index.ts
     Render: pnpm generate:web-frontend-docs
     Verify: pnpm check:web-frontend-docs -->

# Design tokens for code

Owner: `packages/ui/design-tokens/src/index.ts`. For surfaces that cannot load a style sheet, such as the phone app and the panels of Chrome and VS Code, and for drawings made in code. The test `theme-contrast.test.ts` in `apps/web/shared/components/__tests__/` holds the copies equal to the style sheets in [tokens.md](tokens.md).

| Export | What it is | Read by |
| --- | --- | --- |
| `AgiThemeMode` | Type. | `packages/ui/unified-chat` |
| `CssVariableMap` | Type. | this file only |
| `agiTerminalPalette` | Values: [agiTerminalPalette](#agiterminalpalette). | `apps/desktop` |
| `agiTerminalIndexedColors` | Function. | `apps/desktop` |
| `agiBrandScale` | The brand ramps, mode invariant. Values: [agiBrandScale](#agibrandscale). | `apps/mobile`, `packages/ui/unified-chat` |
| `AgiBrandFamily` | Type. | this file only |
| `brandScaleVar` | Function. The `--hue-*` custom property foundation.css declares for one ramp entry. | nothing |
| `agiPalette` | Values: [agiPalette](#agipalette). | `apps/desktop`, `packages/ui/unified-chat` |
| `agiCoolPalette` | Values: [agiCoolPalette](#agicoolpalette). | this file only |
| `agiRadii` | Concrete rungs of the --corner-* ladder foundation.css owns, in the same size-named shape chat.css exposes. Values: [agiRadii](#agiradii). | `apps/mobile` |
| `agiRadiiVar` | Values: [agiRadiiVar](#agiradiivar). | this file only |
| `agiCornerCssVars` | Values: [agiCornerCssVars](#agicornercssvars). | `apps/extension`, `apps/extension-vscode` |
| `agiSymbolPalette` | Values: [agiSymbolPalette](#agisymbolpalette). | `apps/mobile` |
| `agiRibbonMotion` | Values: [agiRibbonMotion](#agiribbonmotion). | `apps/web` |
| `agiSymbolShineBand` | `M -8 -23 C -2 -30 5 -24 4 -16 C 13 -17 9 -5 5 -2 C 13 5 8 10 3 11 C 8 22 -1 29 -6 22 C -14 24 -9 11 -5 7 C -13 1 -8 -6 -5 -8 C -13 -14 -14 -20 -8 -23 Z` | `apps/mobile` |
| `agiSymbolShinePath` | `M 50 24 C 55 24 60 38 66 49 C 72 60 84 79 75 80 C 66 81 60 75 50 75 C 40 75 25 84 23 77 C 21 70 32 52 38 41 C 44 30 45 24 50 24 Z` | nothing |
| `symbolShinePoint` | Function. | `apps/mobile`, `apps/web` |
| `agiMotion` | Values: [agiMotion](#agimotion). | `apps/mobile` |
| `agiMotionCssVars` | Values: [agiMotionCssVars](#agimotioncssvars). | `apps/extension`, `apps/extension-vscode` |
| `agiStreamReveal` | Values: [agiStreamReveal](#agistreamreveal). | `packages/ui/unified-chat` |
| `agiTypography` | Values: [agiTypography](#agitypography). | this file only |
| `agiChatFrameGeometry` | Values: [agiChatFrameGeometry](#agichatframegeometry). | `apps/desktop`, `packages/ui/unified-chat` |
| `agiModelPickerGeometry` | Values: [agiModelPickerGeometry](#agimodelpickergeometry). | `apps/desktop` |
| `agiChatTypography` | Values: [agiChatTypography](#agichattypography). | `apps/desktop`, `apps/mobile` |
| `agiChatTypographyCssVars` | Values: [agiChatTypographyCssVars](#agichattypographycssvars). | `apps/extension` |
| `agiElevation` | The four elevation rungs foundation.css owns, per theme. Values: [agiElevation](#agielevation). | this file only |
| `agiShadows` | Values: [agiShadows](#agishadows). | this file only |
| `agiChatCssVars` | Values: [agiChatCssVars](#agichatcssvars). | this file only |
| `agiNativeColors` | Values: [agiNativeColors](#aginativecolors). | `apps/mobile` |
| `agiMobileColors` | Values: [agiMobileColors](#agimobilecolors). | `apps/mobile` |
| `agiMobileHighContrastColors` | Values: [agiMobileHighContrastColors](#agimobilehighcontrastcolors). | `apps/mobile` |
| `agiMobileEntryColors` | The public site's paper for the screens a person meets before the mobile app: age, welcome, model download and sign-in. Values: [agiMobileEntryColors](#agimobileentrycolors). | `apps/mobile` |
| `agiEntryRadii` | The site's control and box corners, for the same screens. Values: [agiEntryRadii](#agientryradii). | `apps/mobile` |
| `agiProviderBrandColors` | Values: [agiProviderBrandColors](#agiproviderbrandcolors). | `apps/mobile` |
| `AgiProviderMarkPath` | Type. | `apps/web` |
| `agiProviderMarks` | Sign-in provider marks on a 24 unit square, drawn by the web and the mobile sign-in alike. Values: [agiProviderMarks](#agiprovidermarks). | `apps/mobile`, `apps/web` |
| `agiMobileAccentSwatches` | Values: [agiMobileAccentSwatches](#agimobileaccentswatches). | `apps/mobile` |
| `agiMobileNotificationLedColors` | Values: [agiMobileNotificationLedColors](#agimobilenotificationledcolors). | `apps/mobile` |
| `agiProjectAccents` | Values: [agiProjectAccents](#agiprojectaccents). | `apps/mobile` |
| `agiExtensionCssVars` | Values: [agiExtensionCssVars](#agiextensioncssvars). | `apps/extension` |
| `agiVsCodeCssVars` | Values: [agiVsCodeCssVars](#agivscodecssvars). | `apps/extension-vscode` |
| `cssVarsToString` | Function. | `apps/extension`, `apps/extension-vscode` |

### agiTerminalPalette

| Value | Light | Dark |
| --- | --- | --- |
| `black` | `#000000` | same |
| `red` | `#cd3131` | same |
| `green` | `#00bc00` | `#0dbc79` |
| `yellow` | `#949800` | `#e5e510` |
| `blue` | `#0451a5` | `#2472c8` |
| `magenta` | `#bc05bc` | `#bc3fbc` |
| `cyan` | `#0598bc` | `#11a8cd` |
| `white` | `#555555` | `#e5e5e5` |
| `brightBlack` | `#666666` | same |
| `brightRed` | `#cd3131` | `#f14c4c` |
| `brightGreen` | `#14ce14` | `#23d18b` |
| `brightYellow` | `#b5ba00` | `#f5f543` |
| `brightBlue` | `#0451a5` | `#3b8eea` |
| `brightMagenta` | `#bc05bc` | `#d670d6` |
| `brightCyan` | `#0598bc` | `#29b8db` |
| `brightWhite` | `#a5a5a5` | `#e5e5e5` |

### agiBrandScale

| Value | Is |
| --- | --- |
| `cream.50` | `#fcfcf9` |
| `cream.100` | `#f9f9f6` |
| `cream.200` | `#f5f5f2` |
| `charcoal.700` | `#363838` |
| `charcoal.800` | `#2a2c2c` |
| `charcoal.900` | `#1f2121` |
| `terra-cotta.50` | `#f9e8e1` |
| `terra-cotta.100` | `#f5d4c8` |
| `terra-cotta.200` | `#ecad96` |
| `terra-cotta.300` | `#e38664` |
| `terra-cotta.400` | `#da7332` |
| `terra-cotta.500` | `#da7756` |
| `terra-cotta.600` | `#bd5d3a` |
| `terra-cotta.700` | `#743924` |
| `terra-cotta.800` | `#4d2618` |
| `terra-cotta.900` | `#27130c` |
| `terra-cotta.DEFAULT` | `#da7756` |
| `warm-peach.50` | `#ffffff` |
| `warm-peach.100` | `#fef9f6` |
| `warm-peach.200` | `#fce8dd` |
| `warm-peach.300` | `#fad7c4` |
| `warm-peach.400` | `#f7c9b6` |
| `warm-peach.500` | `#f5c1a9` |
| `warm-peach.600` | `#f0a481` |
| `warm-peach.700` | `#eb8759` |
| `warm-peach.800` | `#e66a31` |
| `warm-peach.900` | `#c64f14` |
| `warm-peach.DEFAULT` | `#f5c1a9` |
| `teal.50` | `#8fd9e3` |
| `teal.100` | `#7dd3df` |
| `teal.200` | `#5ac7d7` |
| `teal.300` | `#3ab5c5` |
| `teal.400` | `#2d9ba8` |
| `teal.500` | `#21808d` |
| `teal.600` | `#196068` |
| `teal.700` | `#124043` |
| `teal.800` | `#0a201e` |
| `teal.900` | `#000000` |
| `teal.DEFAULT` | `#21808d` |
| `agent.thinking` | `#a855f7` |
| `agent.active` | `#3b82f6` |
| `agent.success` | `#10b981` |
| `agent.error` | `#ef4444` |
| `agent.warning` | `#f59e0b` |

### agiPalette

| Value | Light | Dark |
| --- | --- | --- |
| `surface.base` | `#ffffff` | `#000000` |
| `surface.raised` | `#ffffff` | `#111111` |
| `surface.overlay` | `#ffffff` | `#111111` |
| `surface.hover` | `#f1f1f1` | `#1c1c1c` |
| `surface.sidebar` | `#f7f7f7` | `#0b0b0b` |
| `surface.input` | `#ffffff` | `#111111` |
| `surface.code` | `#f3f3f3` | `#161616` |
| `text.primary` | `#171717` | `#ececec` |
| `text.secondary` | `#3f3f3f` | `#d0d0d0` |
| `text.muted` | `#666666` | `#9b9b9b` |
| `text.placeholder` | `#666666` | `#9b9b9b` |
| `border.subtle` | `#e4e4e4` | `#222222` |
| `border.strong` | `#d0d0d0` | `#3a3a3a` |
| `accent.primary` | `#2563eb` | same |
| `accent.secondary` | `#2563eb` | same |
| `accent.secondaryText` | `#2563eb` | `#96b4f5` |
| `accent.onSecondary` | `#ffffff` | same |
| `state.danger` | `#dc2626` | `#ef4444` |
| `state.info` | `#2563eb` | `#3b82f6` |
| `state.success` | `#16a34a` | `#22c55e` |
| `state.warning` | `#d97706` | `#f59e0b` |
| `stateText.danger` | `#c01f1f` | `#f48181` |
| `stateText.info` | `#1557e6` | `#689ff8` |
| `stateText.success` | `#107535` | `#22c55e` |
| `stateText.warning` | `#9a5504` | `#f59e0b` |
| `stateFillHover.danger` | `#b91c1c` | `#f87171` |
| `stateOnFill.danger` | `#ffffff` | `#1c150b` |

### agiCoolPalette

| Value | Light | Dark |
| --- | --- | --- |
| `surface.base` | `#ffffff` | `#212121` |
| `surface.raised` | `#ffffff` | `#2f2f2f` |
| `surface.overlay` | `#ffffff` | `#2a2a2d` |
| `surface.hover` | `#f0f0f0` | `#2f2f2f` |
| `surface.sidebar` | `#f9f9f9` | `#171717` |
| `surface.input` | `#ffffff` | `#2f2f2f` |
| `surface.code` | `#f7f7f8` | `#1e1e1e` |
| `text.primary` | `#0d0d0d` | `#ececec` |
| `text.secondary` | `#5d5d5d` | `#b4b4b4` |
| `text.muted` | `#6a6a6a` | `#999999` |
| `text.placeholder` | `#6a6a6a` | `#999999` |
| `border.subtle` | `rgba(0, 0, 0, 0.1)` | `rgba(255, 255, 255, 0.1)` |
| `border.strong` | `rgba(0, 0, 0, 0.16)` | `rgba(255, 255, 255, 0.16)` |
| `accent.primary` | `#0b84ff` | same |
| `accent.secondary` | `#0a6ed1` | same |
| `accent.secondarySoft` | `rgba(11, 132, 255, 0.12)` | `rgba(11, 132, 255, 0.16)` |
| `state.danger` | `#dc2626` | `#ef4444` |
| `state.info` | `#0b84ff` | same |
| `state.success` | `#16a34a` | `#22c55e` |
| `state.warning` | `#b45309` | `#ef8c57` |

### agiRadii

`detail`: `2px`, `compact`: `4px`, `sm`: `6px`, `md`: `8px`, `menu`: `10px`, `lg`: `12px`, `bubble`: `14px`, `xl`: `16px`, `2xl`: `24px`, `3xl`: `32px`, `full`: `9999px`

### agiRadiiVar

`detail`: `--corner-detail`, `compact`: `--corner-compact`, `sm`: `--corner-control`, `md`: `--corner-field`, `menu`: `--corner-menu`, `lg`: `--corner-surface`, `xl`: `--corner-panel`, `bubble`: `--corner-bubble`, `2xl`: `--corner-overlay`, `3xl`: `--corner-hero`, `full`: `--corner-pill`

### agiCornerCssVars

`--corner-detail`: `2px`, `--corner-compact`: `4px`, `--corner-control`: `6px`, `--corner-field`: `8px`, `--corner-menu`: `10px`, `--corner-surface`: `12px`, `--corner-panel`: `16px`, `--corner-bubble`: `14px`, `--corner-overlay`: `24px`, `--corner-hero`: `32px`, `--corner-pill`: `9999px`

### agiSymbolPalette

`shine`: `#ffffff`

### agiRibbonMotion

`center`: `0.5, 0.54`, `textureSize`: `256`, `pathSamples`: `256`, `pathOversampling`: `4`, `stripWidth`: `64`, `flowMapSize`: `128`, `crossSectionRadius`: `0.24`, `minimumMaterialValue`: `40`, `materialSmoothing`: `8`, `pixelRatioLimit`: `2`

### agiMotion

`duration.instant`: `90ms`, `duration.quick`: `160ms`, `duration.moved`: `260ms`, `duration.reveal`: `700ms`, `duration.markFlow`: `4200ms`, `curve.standard`: `cubic-bezier(0.2, 0, 0, 1)`, `curve.exit`: `cubic-bezier(0.4, 0, 1, 1)`

### agiMotionCssVars

`--duration-instant`: `90ms`, `--duration-quick`: `160ms`, `--duration-moved`: `260ms`, `--duration-reveal`: `700ms`, `--duration-mark-flow`: `4200ms`, `--curve-standard`: `cubic-bezier(0.2, 0, 0, 1)`, `--curve-exit`: `cubic-bezier(0.4, 0, 1, 1)`

### agiStreamReveal

`stepMs`: `230`, `idleFlushMs`: `460`, `preferredBoundaryShare`: `0.5`, `maxHoldChars`: `120`, `fadeDuration`: `700ms`, `fadeCurve`: `cubic-bezier(0.2, 0, 0, 1)`

### agiTypography

| Value | Is |
| --- | --- |
| `sans` | `'Mona Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` |
| `serif` | `'Newsreader', Georgia, 'Times New Roman', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` |
| `display` | `'Newsreader', Georgia, 'Times New Roman', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` |
| `greeting` | `'Mona Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` |
| `mono` | `'Mona Sans Mono', 'SF Mono', 'Menlo', 'Monaco', 'Consolas', monospace, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` |

### agiChatFrameGeometry

`sidebarWidth`: `272`, `sidebarCollapsedWidth`: `0`, `sidebarRowHeight`: `32`, `sidebarFontSize`: `14`, `sidebarLineHeight`: `20`, `contentWidth`: `768`, `headerHeight`: `44`, `composerMinHeight`: `52`, `viewportGutter`: `16`, `controlGap`: `8`, `compactBreakpoint`: `768`

### agiModelPickerGeometry

`viewportMargin`: `8`, `rowHeight`: `48`, `rowPaddingBlock`: `4`, `menuWidth`: `320`, `menuMaxHeight`: `320`, `labelFontSize`: `14`, `labelLineHeight`: `20`, `guidanceFontSize`: `12`, `guidanceLineHeight`: `16`

### agiChatTypography

`body.fontSize`: `16`, `body.lineHeight`: `26`, `body.fontWeight`: `400`, `heading1.fontSize`: `24`, `heading1.lineHeight`: `32`, `heading1.fontWeight`: `600`, `heading2.fontSize`: `20`, `heading2.lineHeight`: `28`, `heading2.fontWeight`: `600`, `heading3.fontSize`: `17`, `heading3.lineHeight`: `24`, `heading3.fontWeight`: `600`, `writingSubject.fontSize`: `16`, `writingSubject.lineHeight`: `24`, `writingSubject.fontWeight`: `400`

### agiChatTypographyCssVars

`--chat-type-body-size`: `16px`, `--chat-type-body-height`: `1.625`, `--chat-type-body-weight`: `400`, `--chat-type-heading-1-size`: `24px`, `--chat-type-heading-1-height`: `1.3333333333333333`, `--chat-type-heading-1-weight`: `600`, `--chat-type-heading-2-size`: `20px`, `--chat-type-heading-2-height`: `1.4`, `--chat-type-heading-2-weight`: `600`, `--chat-type-heading-3-size`: `17px`, `--chat-type-heading-3-height`: `1.411764705882353`, `--chat-type-heading-3-weight`: `600`, `--chat-type-writing-subject-size`: `16px`, `--chat-type-writing-subject-height`: `1.5`, `--chat-type-writing-subject-weight`: `400`

### agiElevation

| Value | Light | Dark |
| --- | --- | --- |
| `1` | `0 1px 2px rgb(8 10 12 / 0.06)` | `0 1px 2px rgb(0 0 0 / 0.5)` |
| `2` | `0 2px 4px rgb(8 10 12 / 0.06), 0 4px 12px -4px rgb(8 10 12 / 0.1)` | `0 2px 4px rgb(0 0 0 / 0.4), 0 4px 12px -4px rgb(0 0 0 / 0.6)` |
| `3` | `0 4px 8px rgb(8 10 12 / 0.06), 0 12px 32px -8px rgb(8 10 12 / 0.14)` | `0 4px 8px rgb(0 0 0 / 0.4), 0 12px 32px -8px rgb(0 0 0 / 0.7)` |
| `4` | `0 8px 16px rgb(8 10 12 / 0.08), 0 24px 64px -12px rgb(8 10 12 / 0.2)` | `0 8px 16px rgb(0 0 0 / 0.45), 0 24px 64px -12px rgb(0 0 0 / 0.8)` |

### agiShadows

| Value | Is |
| --- | --- |
| `sm` | `0 1px 2px rgb(8 10 12 / 0.06)` |
| `md` | `0 2px 4px rgb(8 10 12 / 0.06), 0 4px 12px -4px rgb(8 10 12 / 0.1)` |
| `lg` | `0 4px 8px rgb(8 10 12 / 0.06), 0 12px 32px -8px rgb(8 10 12 / 0.14)` |

### agiChatCssVars

| Value | Light | Dark |
| --- | --- | --- |
| `--chat-type-body-size` | `16px` | same |
| `--chat-type-body-height` | `1.625` | same |
| `--chat-type-body-weight` | `400` | same |
| `--chat-type-heading-1-size` | `24px` | same |
| `--chat-type-heading-1-height` | `1.3333333333333333` | same |
| `--chat-type-heading-1-weight` | `600` | same |
| `--chat-type-heading-2-size` | `20px` | same |
| `--chat-type-heading-2-height` | `1.4` | same |
| `--chat-type-heading-2-weight` | `600` | same |
| `--chat-type-heading-3-size` | `17px` | same |
| `--chat-type-heading-3-height` | `1.411764705882353` | same |
| `--chat-type-heading-3-weight` | `600` | same |
| `--chat-type-writing-subject-size` | `16px` | same |
| `--chat-type-writing-subject-height` | `1.5` | same |
| `--chat-type-writing-subject-weight` | `400` | same |
| `--chat-bg` | `#ffffff` | `#000000` |
| `--chat-fg` | `#171717` | `#ececec` |
| `--chat-surface-base` | `#ffffff` | `#000000` |
| `--chat-surface-elevated` | `#ffffff` | `#111111` |
| `--chat-surface-overlay` | `#ffffff` | `#111111` |
| `--chat-surface-hover` | `#f1f1f1` | `#1c1c1c` |
| `--chat-loading-placeholder` | `#f1f1f1` | `#1c1c1c` |
| `--chat-loading-indicator` | `#666666` | `#9b9b9b` |
| `--chat-sidebar-bg` | `#f7f7f7` | `#0b0b0b` |
| `--chat-input-bg` | `#ffffff` | `#111111` |
| `--chat-code-bg` | `#f3f3f3` | `#161616` |
| `--chat-text-primary` | `#171717` | `#ececec` |
| `--chat-text-secondary` | `#3f3f3f` | `#d0d0d0` |
| `--chat-text-muted` | `#666666` | `#9b9b9b` |
| `--chat-text-placeholder` | `#666666` | `#9b9b9b` |
| `--chat-border` | `#e4e4e4` | `#222222` |
| `--chat-border-strong` | `#d0d0d0` | `#3a3a3a` |
| `--chat-border-subtle` | `#e4e4e4` | `#222222` |
| `--chat-accent-primary` | `#2563eb` | same |
| `--chat-accent-secondary` | `#2563eb` | same |
| `--chat-user-bubble-bg` | `#f1f1f1` | `#111111` |
| `--chat-thinking-text` | `#3f3f3f` | `#d0d0d0` |
| `--chat-thinking-line` | `#e4e4e4` | `#222222` |
| `--chat-badge-neutral` | `#666666` | `#9b9b9b` |
| `--chat-destructive` | `#dc2626` | `#ef4444` |
| `--chat-info` | `#2563eb` | `#3b82f6` |
| `--chat-success` | `#16a34a` | `#22c55e` |
| `--chat-warning` | `#d97706` | `#f59e0b` |
| `--chat-radius-sm` | `6px` | same |
| `--chat-radius-md` | `8px` | same |
| `--chat-radius-lg` | `12px` | same |
| `--chat-radius-xl` | `16px` | same |
| `--chat-radius-2xl` | `24px` | same |
| `--chat-user-bubble-radius` | `14px` | same |
| `--chat-font-sans` | `'Mona Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` | same |
| `--chat-font-serif` | `'Newsreader', Georgia, 'Times New Roman', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` | same |
| `--chat-font-display` | `'Newsreader', Georgia, 'Times New Roman', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` | same |
| `--chat-font-greeting` | `'Mona Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` | same |
| `--chat-font-mono` | `'Mona Sans Mono', 'SF Mono', 'Menlo', 'Monaco', 'Consolas', monospace, 'Apple Color Emoji', 'Segoe UI Emoji', 'Segoe UI Symbol', 'Noto Color Emoji'` | same |
| `--chat-shadow-sm` | `0 1px 2px rgb(8 10 12 / 0.06)` | `0 1px 2px rgb(0 0 0 / 0.5)` |
| `--chat-shadow-md` | `0 2px 4px rgb(8 10 12 / 0.06), 0 4px 12px -4px rgb(8 10 12 / 0.1)` | `0 2px 4px rgb(0 0 0 / 0.4), 0 4px 12px -4px rgb(0 0 0 / 0.6)` |
| `--chat-shadow-lg` | `0 4px 8px rgb(8 10 12 / 0.06), 0 12px 32px -8px rgb(8 10 12 / 0.14)` | `0 4px 8px rgb(0 0 0 / 0.4), 0 12px 32px -8px rgb(0 0 0 / 0.7)` |

### agiNativeColors

| Value | Light | Dark |
| --- | --- | --- |
| `terraCotta` | `#da7756` | same |
| `teal` | `#21808d` | same |
| `warmPeach` | `#f5c1a9` | same |
| `background` | `#ffffff` | `#000000` |
| `surfaceBase` | `#ffffff` | `#000000` |
| `surfaceElevated` | `#ffffff` | `#111111` |
| `surfaceOverlay` | `#ffffff` | `#111111` |
| `surfaceHover` | `#f1f1f1` | `#1c1c1c` |
| `textPrimary` | `#171717` | `#ececec` |
| `textSecondary` | `rgba(13, 13, 13, 0.75)` | `rgba(255, 255, 255, 0.75)` |
| `textMuted` | `rgba(13, 13, 13, 0.5)` | `rgba(255, 255, 255, 0.5)` |
| `border` | `#e4e4e4` | `#222222` |
| `borderLight` | `rgba(0, 0, 0, 0.06)` | `rgba(255, 255, 255, 0.06)` |
| `charcoal900` | `#f0f0f0` | `#1f2121` |
| `charcoal800` | `#e5e5e5` | `#2a2c2c` |
| `charcoal700` | `#d4d4d4` | `#363838` |
| `agentThinking` | `#a855f7` | same |
| `agentActive` | `#3b82f6` | same |
| `agentSuccess` | `#10b981` | same |
| `agentError` | `#ef4444` | same |
| `agentWarning` | `#f59e0b` | same |
| `white` | `#ffffff` | same |
| `black` | `#000000` | same |
| `transparent` | `transparent` | same |
| `scrim` | `rgba(0, 0, 0, 0.55)` | same |

### agiMobileColors

| Value | Light | Dark |
| --- | --- | --- |
| `terraCotta` | `#111111` | `#f4f4f4` |
| `teal` | `#111111` | `#f4f4f4` |
| `warmPeach` | `#ececec` | `#2f2f2f` |
| `background` | `#ffffff` | `#000000` |
| `surfaceBase` | `#f7f7f7` | `#171717` |
| `surfaceElevated` | `#ffffff` | `#212121` |
| `surfaceOverlay` | `#ffffff` | `#2a2a2a` |
| `surfaceHover` | `#ececec` | `#303030` |
| `switchTrackOff` | `#e3e3e3` | `#39393d` |
| `switchTrackOffIos` | `#757575` | `#39393d` |
| `switchOutline` | `#757575` | `#8e8e93` |
| `switchTrackOn` | `#0c755c` | `#0f9a77` |
| `switchThumb` | `#ffffff` | same |
| `textPrimary` | `#111111` | `#f4f4f4` |
| `textSecondary` | `rgba(17, 17, 17, 0.72)` | `rgba(244, 244, 244, 0.74)` |
| `textMuted` | `rgba(17, 17, 17, 0.62)` | `rgba(244, 244, 244, 0.56)` |
| `border` | `rgba(17, 17, 17, 0.09)` | `rgba(255, 255, 255, 0.10)` |
| `borderLight` | `rgba(17, 17, 17, 0.06)` | `rgba(255, 255, 255, 0.06)` |
| `charcoal900` | `#f7f7f7` | `#111111` |
| `charcoal800` | `#eeeeee` | `#1f1f1f` |
| `charcoal700` | `#dddddd` | `#2f2f2f` |
| `agentThinking` | `#7138f4` | `#a78bfa` |
| `agentActive` | `#1557e7` | `#64a8fa` |
| `agentSuccess` | `#0c755c` | `#11ad87` |
| `agentError` | `#c01f1f` | `#f87171` |
| `agentWarning` | `#9b5504` | `#fbbf24` |
| `accentSurface` | `rgba(17, 17, 17, 0.08)` | `rgba(244, 244, 244, 0.12)` |
| `accentBorder` | `rgba(17, 17, 17, 0.16)` | `rgba(244, 244, 244, 0.24)` |
| `accentText` | `#ffffff` | `#000000` |
| `inputSurface` | `rgba(17, 17, 17, 0.03)` | `rgba(255, 255, 255, 0.04)` |
| `composerBorder` | `rgba(17, 17, 17, 0.08)` | `rgba(255, 255, 255, 0.08)` |
| `successSurface` | `rgba(16, 163, 127, 0.08)` | `rgba(16, 163, 127, 0.12)` |
| `successBorder` | `rgba(16, 163, 127, 0.35)` | `rgba(16, 163, 127, 0.36)` |
| `warningSurface` | `rgba(217, 119, 6, 0.12)` | `rgba(251, 191, 36, 0.14)` |
| `warningBorder` | `rgba(217, 119, 6, 0.28)` | `rgba(251, 191, 36, 0.30)` |
| `dangerSurface` | `rgba(220, 38, 38, 0.10)` | `rgba(248, 113, 113, 0.13)` |
| `dangerBorder` | `rgba(220, 38, 38, 0.28)` | `rgba(248, 113, 113, 0.32)` |
| `diffAddedFill` | `#dcf5e4` | `#0f2e1d` |
| `diffAddedText` | `#0f5a32` | `#7fd6a8` |
| `diffRemovedFill` | `#fde6e6` | `#3a1216` |
| `diffRemovedText` | `#8f1d22` | `#f5a3a8` |
| `neutralSurface` | `rgba(17, 17, 17, 0.08)` | `rgba(255, 255, 255, 0.07)` |
| `neutralBorder` | `rgba(17, 17, 17, 0.16)` | `rgba(255, 255, 255, 0.12)` |
| `purple` | `#7834ec` | `#a78bfa` |
| `purpleSurface` | `rgba(124, 58, 237, 0.12)` | `rgba(167, 139, 250, 0.14)` |
| `progressTrack` | `rgba(17, 17, 17, 0.08)` | `rgba(255, 255, 255, 0.08)` |
| `brandAmber` | `#f0a84a` | same |
| `white` | `#ffffff` | same |
| `black` | `#000000` | same |
| `transparent` | `transparent` | same |
| `scrim` | `rgba(0, 0, 0, 0.46)` | `rgba(0, 0, 0, 0.62)` |
| `cameraOverlaySurface` | `rgba(0, 0, 0, 0.50)` | same |
| `cameraOverlaySurfaceStrong` | `rgba(0, 0, 0, 0.75)` | same |
| `cameraOverlayBorder` | `rgba(255, 255, 255, 0.16)` | same |
| `cameraOverlayText` | `#ffffff` | same |
| `cameraOverlayTextMuted` | `rgba(255, 255, 255, 0.68)` | same |
| `cameraScanRegionSurface` | `rgba(16, 163, 127, 0.20)` | same |
| `cameraScanRegionBorder` | `rgba(16, 163, 127, 0.75)` | same |
| `cameraShutterBorder` | `rgba(255, 255, 255, 0.35)` | same |
| `voiceCompanionBgStart` | `#2a1010` | same |
| `voiceCompanionBgMid` | `#0e0808` | same |
| `voiceCompanionBgEnd` | `#050305` | same |
| `voiceConversationBgStart` | `#1a1040` | same |
| `voiceConversationBgMid` | `#0d0d1a` | same |
| `voiceConversationBgEnd` | `#050508` | same |
| `voiceOrbStart` | `#8b8cf7` | same |
| `voiceOrbMid` | `#c4c8fb` | same |
| `voiceOrbEnd` | `#f2f4ff` | same |
| `voiceControlSurface` | `rgba(255, 255, 255, 0.10)` | same |
| `voiceTranscriptSurface` | `rgba(255, 255, 255, 0.04)` | same |
| `voiceAccentBorder` | `rgba(244, 244, 244, 0.20)` | same |
| `voiceSheetSurface` | `rgba(12, 12, 16, 0.97)` | same |
| `voiceOverlaySurface` | `rgba(15, 15, 15, 0.95)` | same |
| `voiceTextMuted` | `rgba(255, 255, 255, 0.64)` | same |
| `voiceTextSubtle` | `rgba(255, 255, 255, 0.52)` | same |

### agiMobileHighContrastColors

| Value | Light | Dark |
| --- | --- | --- |
| `terraCotta` | `#000000` | `#ffffff` |
| `teal` | `#000000` | `#ffffff` |
| `warmPeach` | `#e0e0e0` | `#2f2f2f` |
| `background` | `#ffffff` | `#000000` |
| `surfaceBase` | `#ffffff` | `#000000` |
| `surfaceElevated` | `#ffffff` | `#111111` |
| `surfaceOverlay` | `#f2f2f2` | `#1a1a1a` |
| `surfaceHover` | `#e0e0e0` | `#262626` |
| `switchTrackOff` | `#e0e0e0` | `#262626` |
| `switchTrackOffIos` | `#595959` | `#262626` |
| `switchOutline` | `#595959` | `#a6a6a6` |
| `switchTrackOn` | `#006b52` | `#0f9a77` |
| `switchThumb` | `#ffffff` | same |
| `textPrimary` | `#000000` | `#ffffff` |
| `textSecondary` | `#000000` | `#ffffff` |
| `textMuted` | `#333333` | `#d9d9d9` |
| `border` | `#000000` | `#ffffff` |
| `borderLight` | `#595959` | `#a6a6a6` |
| `charcoal900` | `#f7f7f7` | `#111111` |
| `charcoal800` | `#eeeeee` | `#1f1f1f` |
| `charcoal700` | `#dddddd` | `#2f2f2f` |
| `agentThinking` | `#6b2ff4` | `#a78bfa` |
| `agentActive` | `#1454de` | `#64a8fa` |
| `agentSuccess` | `#006b52` | `#11ad87` |
| `agentError` | `#a60000` | `#f87171` |
| `agentWarning` | `#8a4200` | `#fbbf24` |
| `accentSurface` | `#e0e0e0` | `#262626` |
| `accentBorder` | `#000000` | `#ffffff` |
| `accentText` | `#ffffff` | `#000000` |
| `inputSurface` | `#ffffff` | `#111111` |
| `composerBorder` | `#000000` | `#ffffff` |
| `successSurface` | `rgba(16, 163, 127, 0.08)` | `rgba(16, 163, 127, 0.12)` |
| `successBorder` | `#006b52` | `#66e0bd` |
| `warningSurface` | `rgba(217, 119, 6, 0.12)` | `rgba(251, 191, 36, 0.14)` |
| `warningBorder` | `#8a4200` | `#ffd666` |
| `dangerSurface` | `rgba(220, 38, 38, 0.10)` | `rgba(248, 113, 113, 0.13)` |
| `dangerBorder` | `#a60000` | `#ff8f8f` |
| `diffAddedFill` | `#dcf5e4` | `#0f2e1d` |
| `diffAddedText` | `#0f5a32` | `#7fd6a8` |
| `diffRemovedFill` | `#fde6e6` | `#3a1216` |
| `diffRemovedText` | `#8f1d22` | `#f5a3a8` |
| `neutralSurface` | `#f2f2f2` | `#1a1a1a` |
| `neutralBorder` | `#000000` | `#ffffff` |
| `purple` | `#742eeb` | `#a78bfa` |
| `purpleSurface` | `rgba(124, 58, 237, 0.12)` | `rgba(167, 139, 250, 0.14)` |
| `progressTrack` | `#737373` | same |
| `brandAmber` | `#f0a84a` | same |
| `white` | `#ffffff` | same |
| `black` | `#000000` | same |
| `transparent` | `transparent` | same |
| `scrim` | `rgba(0, 0, 0, 0.46)` | `rgba(0, 0, 0, 0.62)` |
| `cameraOverlaySurface` | `rgba(0, 0, 0, 0.50)` | same |
| `cameraOverlaySurfaceStrong` | `rgba(0, 0, 0, 0.75)` | same |
| `cameraOverlayBorder` | `#ffffff` | same |
| `cameraOverlayText` | `#ffffff` | same |
| `cameraOverlayTextMuted` | `#ffffff` | same |
| `cameraScanRegionSurface` | `rgba(16, 163, 127, 0.20)` | same |
| `cameraScanRegionBorder` | `#66e0bd` | same |
| `cameraShutterBorder` | `#ffffff` | same |
| `voiceCompanionBgStart` | `#2a1010` | same |
| `voiceCompanionBgMid` | `#0e0808` | same |
| `voiceCompanionBgEnd` | `#050305` | same |
| `voiceConversationBgStart` | `#1a1040` | same |
| `voiceConversationBgMid` | `#0d0d1a` | same |
| `voiceConversationBgEnd` | `#050508` | same |
| `voiceOrbStart` | `#8b8cf7` | same |
| `voiceOrbMid` | `#c4c8fb` | same |
| `voiceOrbEnd` | `#f2f4ff` | same |
| `voiceControlSurface` | `#262626` | same |
| `voiceTranscriptSurface` | `#111111` | same |
| `voiceAccentBorder` | `#ffffff` | same |
| `voiceSheetSurface` | `rgba(12, 12, 16, 0.97)` | same |
| `voiceOverlaySurface` | `rgba(15, 15, 15, 0.95)` | same |
| `voiceTextMuted` | `rgba(255, 255, 255, 0.64)` | same |
| `voiceTextSubtle` | `rgba(255, 255, 255, 0.52)` | same |

### agiMobileEntryColors

| Value | Light | Dark |
| --- | --- | --- |
| `ground` | `#ffffff` | `#000000` |
| `square` | `rgba(17, 24, 39, 0.055)` | `rgba(255, 255, 255, 0.07)` |
| `card` | `#ffffff` | `#0f0f0f` |
| `cardEdge` | `rgba(17, 24, 39, 0.055)` | `rgba(255, 255, 255, 0.07)` |
| `cardShadow` | `0px 22px 36px -14px rgba(17, 24, 39, 0.09)` | `0px 24px 40px -18px rgba(0, 0, 0, 0.6)` |
| `line` | `#e5e7eb` | `#242424` |
| `lineStrong` | `#bdc2ca` | `#3a3a3a` |
| `control` | `#6b7280` | `#767e8b` |
| `ink` | `#111827` | `#f8fafc` |
| `text` | `#374151` | `#cfd3d9` |
| `blue` | `#2563eb` | same |
| `bluePressed` | `#2156c8` | same |
| `onBlue` | `#ffffff` | same |
| `blueEdge` | `inset 0px 1px 0px rgba(255, 255, 255, 0.2)` | same |
| `disabled` | `#f1f2f4` | `#212121` |
| `pressed` | `#f8fafc` | `#070707` |
| `link` | `#2563eb` | `#96b4f5` |
| `danger` | `#b91c1c` | `#fca5a5` |

### agiEntryRadii

`control`: `10`, `box`: `18`

### agiProviderBrandColors

`googleBlue`: `#4285f4`, `googleRed`: `#ea4335`, `googleYellow`: `#fbbc05`, `googleGreen`: `#34a853`, `microsoftRed`: `#f25022`, `microsoftGreen`: `#7fba00`, `microsoftBlue`: `#00a4ef`, `microsoftYellow`: `#ffb900`

### agiProviderMarks

| Value | Is |
| --- | --- |
| `google.0.fill` | `googleBlue` |
| `google.0.d` | `M23.52 12.27c0-.85-.08-1.67-.22-2.45H12v4.64h6.46a5.53 5.53 0 0 1-2.4 3.63v3.01h3.88c2.27-2.09 3.58-5.17 3.58-8.83Z` |
| `google.1.fill` | `googleGreen` |
| `google.1.d` | `M12 24c3.24 0 5.96-1.08 7.94-2.9l-3.88-3.01c-1.08.72-2.45 1.15-4.06 1.15-3.13 0-5.78-2.11-6.72-4.96H1.29v3.12A12 12 0 0 0 12 24Z` |
| `google.2.fill` | `googleYellow` |
| `google.2.d` | `M5.28 14.28a7.2 7.2 0 0 1 0-4.56V6.6H1.29a12 12 0 0 0 0 10.8l3.99-3.12Z` |
| `google.3.fill` | `googleRed` |
| `google.3.d` | `M12 4.75c1.76 0 3.34.61 4.59 1.8l3.44-3.44C17.95 1.19 15.23 0 12 0A12 12 0 0 0 1.29 6.6l3.99 3.12C6.22 6.87 8.87 4.75 12 4.75Z` |
| `github.0.fill` | `ink` |
| `github.0.d` | `M12 .5A11.5 11.5 0 0 0 .5 12c0 5.08 3.29 9.39 7.86 10.92.58.1.79-.25.79-.55v-1.94c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.72.08-.7.08-.7 1...` (cut) |
| `microsoft.0.fill` | `microsoftRed` |
| `microsoft.0.d` | `M2 2h9.5v9.5H2Z` |
| `microsoft.1.fill` | `microsoftGreen` |
| `microsoft.1.d` | `M12.5 2H22v9.5h-9.5Z` |
| `microsoft.2.fill` | `microsoftBlue` |
| `microsoft.2.d` | `M2 12.5h9.5V22H2Z` |
| `microsoft.3.fill` | `microsoftYellow` |
| `microsoft.3.d` | `M12.5 12.5H22V22h-9.5Z` |
| `apple.0.fill` | `ink` |
| `apple.0.d` | `M17.05 12.7c-.03-2.6 2.12-3.85 2.22-3.91-1.21-1.77-3.09-2.02-3.76-2.05-1.6-.16-3.12.94-3.93.94-.82 0-2.07-.92-3.4-.9-1.75.03-3.36 1.02-4.26 2.58-1.82 3.16-.47 7...` (cut) |

### agiMobileAccentSwatches

`neutral.light`: `#111111`, `neutral.dark`: `#f4f4f4`, `blue.light`: `#1658ea`, `blue.dark`: `#64a8fa`, `cyan.light`: `#0a6e84`, `cyan.dark`: `#22d3ee`, `green.light`: `#0c735a`, `green.dark`: `#12bb91`, `lime.light`: `#4d6f00`, `lime.dark`: `#a3e635`, `yellow.light`: `#825d00`, `yellow.dark`: `#facc15`, `orange.light`: `#b0380a`, `orange.dark`: `#fb923c`, `rose.light`: `#c61a3f`, `rose.dark`: `#fb7e90`, `magenta.light`: `#b4208f`, `magenta.dark`: `#f78fdc`, `violet.light`: `#7a38ed`, `violet.dark`: `#af95fa`

### agiMobileNotificationLedColors

`critical`: `#ef4444`, `high`: `#f59e0b`, `normal`: `#21808d`, `low`: `#21808d`

### agiProjectAccents

`0.id`: `emerald`, `0.label`: `Emerald`, `0.hex`: `#10b981`, `1.id`: `sky`, `1.label`: `Sky`, `1.hex`: `#0ea5e9`, `2.id`: `amber`, `2.label`: `Amber`, `2.hex`: `#f59e0b`, `3.id`: `rose`, `3.label`: `Rose`, `3.hex`: `#f43f5e`, `4.id`: `violet`, `4.label`: `Violet`, `4.hex`: `#8b5cf6`, `5.id`: `zinc`, `5.label`: `Zinc`, `5.hex`: `#71717a`

### agiExtensionCssVars

| Value | Light | Dark |
| --- | --- | --- |
| `--agi-ext-bg` | `#ffffff` | `#000000` |
| `--agi-ext-surface` | `#ffffff` | `#111111` |
| `--agi-ext-overlay` | `#ffffff` | `#111111` |
| `--agi-ext-raised` | `#ffffff` | `#1c1c1c` |
| `--agi-ext-raised-hover` | `#f1f1f1` | `#222222` |
| `--agi-ext-hover` | `#f1f1f1` | `#1c1c1c` |
| `--agi-ext-text` | `#171717` | `#ececec` |
| `--agi-ext-text-muted` | `#3f3f3f` | `#d0d0d0` |
| `--agi-ext-text-placeholder` | `#666666` | `#9b9b9b` |
| `--agi-ext-logo-surface` | `#ffffff` | same |
| `--agi-ext-border` | `#e4e4e4` | `#222222` |
| `--agi-ext-border-strong` | `#8a8a8a` | `#666666` |
| `--agi-ext-border-control` | `#8a8a8a` | `#9b9b9b` |
| `--agi-ext-primary` | `#2563eb` | same |
| `--agi-ext-on-primary` | `#ffffff` | same |
| `--agi-ext-primary-hover` | `#2563eb` | same |
| `--agi-ext-accent` | `#2563eb` | same |
| `--agi-ext-accent-hover` | `#2563eb` | same |
| `--agi-ext-accent-text` | `#1d4ed8` | `#96b4f5` |
| `--agi-ext-accent-secondary` | `#2563eb` | same |
| `--agi-ext-focus` | `#2563eb` | `#96b4f5` |
| `--agi-ext-brand` | `#171717` | `#ececec` |
| `--agi-ext-brand-alt` | `#3f3f3f` | `#d0d0d0` |
| `--agi-ext-on-accent` | `#ffffff` | same |
| `--agi-ext-toggle-knob` | `#ffffff` | same |
| `--agi-ext-shadow-panel` | `rgba(0, 0, 0, 0.12)` | same |
| `--agi-ext-danger` | `#c9252b` | same |
| `--agi-ext-danger-fill` | `#c9252b` | same |
| `--agi-ext-danger-hover` | `#c9252b` | same |
| `--agi-ext-on-danger` | `#ffffff` | same |
| `--agi-ext-danger-text` | `#c2252b` | `#f0888f` |
| `--agi-ext-danger-bg` | `#fafafa` | `#0b0b0b` |
| `--agi-ext-danger-border` | `#c2252b` | `#f0888f` |
| `--agi-ext-danger-shadow` | `transparent` | same |
| `--agi-ext-transparent-shadow` | `transparent` | same |
| `--agi-ext-success` | `#1e744b` | `#5ec292` |
| `--agi-ext-success-text` | `#1e744b` | `#5ec292` |
| `--agi-ext-success-bg` | `#fafafa` | `#0b0b0b` |
| `--agi-ext-success-border` | `#1e744b` | `#5ec292` |
| `--agi-ext-warning` | `#171717` | `#ececec` |
| `--agi-ext-warning-text` | `#171717` | `#ececec` |
| `--agi-ext-warning-bg` | `#fafafa` | `#0b0b0b` |
| `--agi-ext-warning-border` | `#171717` | `#ececec` |
| `--agi-ext-info-text` | `#1a6aa4` | `#63b3e0` |
| `--agi-ext-modal-shadow` | `rgba(0, 0, 0, 0.32)` | `rgba(0, 0, 0, 0.5)` |
| `--agi-ext-scrim` | `rgba(0, 0, 0, 0.45)` | `rgba(0, 0, 0, 0.6)` |
| `--agi-ext-elevation-1` | `0 1px 2px rgb(8 10 12 / 0.06)` | `0 1px 2px rgb(0 0 0 / 0.5)` |
| `--agi-ext-elevation-2` | `0 2px 4px rgb(8 10 12 / 0.06), 0 4px 12px -4px rgb(8 10 12 / 0.1)` | `0 2px 4px rgb(0 0 0 / 0.4), 0 4px 12px -4px rgb(0 0 0 / 0.6)` |
| `--agi-ext-elevation-3` | `0 4px 8px rgb(8 10 12 / 0.06), 0 12px 32px -8px rgb(8 10 12 / 0.14)` | `0 4px 8px rgb(0 0 0 / 0.4), 0 12px 32px -8px rgb(0 0 0 / 0.7)` |
| `--agi-ext-elevation-4` | `0 8px 16px rgb(8 10 12 / 0.08), 0 24px 64px -12px rgb(8 10 12 / 0.2)` | `0 8px 16px rgb(0 0 0 / 0.45), 0 24px 64px -12px rgb(0 0 0 / 0.8)` |

### agiVsCodeCssVars

| Value | Is |
| --- | --- |
| `--agi-vscode-qr-background` | `#ffffff` |
| `--agi-vscode-bg` | `#212121` |
| `--agi-vscode-surface` | `#171717` |
| `--agi-vscode-overlay` | `#2a2a2d` |
| `--agi-vscode-text` | `#ececec` |
| `--agi-vscode-text-muted` | `#b4b4b4` |
| `--agi-vscode-border` | `rgba(255, 255, 255, 0.16)` |
| `--agi-vscode-button` | `#0b84ff` |
| `--agi-vscode-button-text` | `#ffffff` |
| `--agi-vscode-focus` | `#0b84ff` |
| `--agi-vscode-hover` | `#2f2f2f` |
| `--agi-vscode-terra` | `#0a6ed1` |
| `--agi-vscode-success` | `#22c55e` |
| `--agi-vscode-warning` | `#ef8c57` |
| `--agi-vscode-warning-bg` | `rgba(239, 140, 87, 0.12)` |
| `--agi-vscode-warning-border` | `rgba(239, 140, 87, 0.32)` |
| `--agi-vscode-danger` | `var(--vscode-errorForeground, #ef4444)` |
| `--agi-vscode-danger-bg` | `rgba(239, 68, 68, 0.12)` |
| `--agi-vscode-danger-border` | `rgba(239, 68, 68, 0.3)` |
| `--agi-vscode-diff-added-bg` | `var(--vscode-diffEditor-insertedLineBackground, rgba(76, 175, 80, 0.08))` |
| `--agi-vscode-diff-removed-bg` | `var(--vscode-diffEditor-removedLineBackground, rgba(244, 67, 54, 0.08))` |
| `--agi-vscode-diff-modified-bg` | `rgba(255, 152, 0, 0.06)` |
| `--agi-vscode-diff-added-gutter` | `var(--vscode-diffEditor-insertedTextBorder, #4caf50)` |
| `--agi-vscode-diff-removed-gutter` | `var(--vscode-diffEditor-removedTextBorder, #f44336)` |
| `--agi-vscode-diff-modified-gutter` | `#ff9800` |
| `--agi-vscode-qr-quiet-zone` | `#ffffff` |
