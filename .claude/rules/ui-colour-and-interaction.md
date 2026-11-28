---
paths:
  - 'apps/web/**'
  - 'packages/ui/**'
  - 'apps/desktop/src/**'
  - 'apps/extension/**'
  - 'apps/extension-vscode/**'
---

# UI colour tokens and interaction primitives

Before changing a colour token, a menu, a confirmation or a loading state in these paths, read
`docs/standards/ui-colour-and-interaction.md`: a token names a role (fill, text, on-fill), not a
hue, and `useConfirmAction`, `useMenuKeyboard` and `Spinner` are required.
