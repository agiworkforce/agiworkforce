import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import ts from 'typescript';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@agiworkforce/ui';

const repoRoot = resolve(process.cwd(), '../..');
const primitivesDir = resolve(repoRoot, 'packages/ui/ui/src/primitives');
const MODAL_ENGINES = /from '(@radix-ui\/react-dialog|@radix-ui\/react-alert-dialog|vaul)'/;
const LOCK_ATTRIBUTE = 'data-scroll-locked';

const OPEN: Record<string, () => ReactElement> = {
  Dialog: () => (
    <Dialog open>
      <DialogContent>
        <DialogTitle>Rename project</DialogTitle>
        <DialogDescription>Give the project a new name.</DialogDescription>
        <div data-testid="inside">Body</div>
      </DialogContent>
    </Dialog>
  ),
  AlertDialog: () => (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogTitle>Delete conversation</AlertDialogTitle>
        <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
        <div data-testid="inside">Body</div>
      </AlertDialogContent>
    </AlertDialog>
  ),
  Sheet: () => (
    <Sheet open>
      <SheetContent side="left">
        <SheetTitle>Navigation</SheetTitle>
        <SheetDescription>Every destination.</SheetDescription>
        <div data-testid="inside">Body</div>
      </SheetContent>
    </Sheet>
  ),
  Drawer: () => (
    <Drawer open>
      <DrawerContent>
        <DrawerTitle>Attach</DrawerTitle>
        <DrawerDescription>Choose a source.</DrawerDescription>
        <div data-testid="inside">Body</div>
      </DrawerContent>
    </Drawer>
  ),
};

function modalPrimitives(): string[] {
  return readdirSync(primitivesDir)
    .filter((name) => name.endsWith('.tsx'))
    .filter((name) => MODAL_ENGINES.test(readFileSync(join(primitivesDir, name), 'utf8')))
    .map((name) => name.replace(/\.tsx$/, ''))
    .sort();
}

function wheelIsCancelled(target: Element): boolean {
  const event = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 120 });
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
});

describe('a modal holds the page behind it still', () => {
  it('knows every modal primitive the design system ships', () => {
    expect(modalPrimitives()).toEqual(Object.keys(OPEN).sort());
  });

  for (const name of Object.keys(OPEN)) {
    it(`${name} locks the page scroll while open and releases it when it closes`, () => {
      const behind = document.createElement('div');
      behind.textContent = 'Page content';
      document.body.appendChild(behind);

      const view = render(OPEN[name]!());
      expect(Number(document.body.getAttribute(LOCK_ATTRIBUTE))).toBeGreaterThan(0);
      expect(wheelIsCancelled(behind)).toBe(true);
      expect(screen.getByTestId('inside')).toBeInTheDocument();

      view.unmount();
      expect(document.body.hasAttribute(LOCK_ATTRIBUTE)).toBe(false);
    });
  }
});

const HAND_ROLLED_ROOTS = ['apps/web/app', 'apps/web/features', 'apps/web/shared', 'packages/ui'];
const KEYBOARD_CONTRACT_HOOKS = new Set(['useDialogKeyboard', 'useOverlayDialog']);
// A portalled reader locks the body of the document it renders into, which it
// reaches as ownerDocument.body rather than the global document.body.
const BODY_OVERFLOW = /(?:^|\.)body\.style\.overflow$/;

/**
 * Dialogs drawn by hand rather than on a primitive, which take no scroll lock.
 * Each is recorded for the lane that owns it; a new one fails here instead of
 * joining them.
 */
const UNLOCKED_HAND_ROLLED_MODALS: Record<string, string> = {
  'apps/web/app/gallery/GalleryClient.tsx':
    'three hand-drawn gallery previews, no scroll lock on a scrolling page; owned by the public pages lane (apps/web/app/gallery)',
  'apps/web/features/chat/components/ImageGenerationCard.tsx':
    'hand-drawn image editor and aspect dialogs, no scroll lock; owned by the chat lanes (apps/web/features/chat)',
  'apps/web/features/chat/components/artifacts/ArtifactsPanel.tsx':
    'hand-drawn full-screen sheet on a phone, no scroll lock; owned by the chat lanes (apps/web/features/chat)',
  'apps/web/features/chat/components/research/ResearchPanel.tsx':
    'hand-drawn full-screen sheet on a phone, no scroll lock; owned by the chat lanes (apps/web/features/chat)',
  'apps/web/features/chat/components/work-session/WorkSessionPanel.tsx':
    'hand-drawn full-screen sheet on a phone, no scroll lock; owned by the chat lanes (apps/web/features/chat)',
  'apps/web/features/desktop-host/components/BrowserToolsDialog.tsx':
    'hand-drawn desktop-host dialog, no scroll lock; owned by the desktop lane (apps/web/features/desktop-host)',
  'apps/web/features/desktop-host/components/LocalCommandDialog.tsx':
    'hand-drawn desktop-host dialog, no scroll lock; owned by the desktop lane (apps/web/features/desktop-host)',
  'apps/web/features/desktop-host/components/LocalFolderAttachDialog.tsx':
    'hand-drawn desktop-host dialog, no scroll lock; owned by the desktop lane (apps/web/features/desktop-host)',
  'apps/web/features/support/components/SupportPanel.tsx':
    'hand-drawn support panel, modal on a narrow viewport only, no scroll lock; owned by the support lane (apps/web/features/support)',
  'packages/ui/unified-chat/src/components/AttachmentMenu.tsx':
    'hand-drawn dialog in the desktop chat package, no scroll lock; owned by the desktop lane (packages/ui/unified-chat)',
  'packages/ui/unified-chat/src/components/ChatInterface.tsx':
    'hand-drawn dialog in the desktop chat package, no scroll lock; owned by the desktop lane (packages/ui/unified-chat)',
  'packages/ui/unified-chat/src/components/CommandPalette.tsx':
    'hand-drawn dialog in the desktop chat package, no scroll lock; owned by the desktop lane (packages/ui/unified-chat)',
  'packages/ui/unified-chat/src/components/library/LibraryView.tsx':
    'hand-drawn dialog in the desktop chat package, no scroll lock; owned by the desktop lane (packages/ui/unified-chat)',
  'packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx':
    'hand-drawn dialog in the desktop chat package, no scroll lock; owned by the desktop lane (packages/ui/unified-chat)',
};

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '__tests__') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) sourceFiles(full, out);
    else if (/\.tsx$/.test(entry.name) && !/\.(test|spec|stories)\.tsx$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function parse(file: string, text: string): ts.SourceFile {
  return ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
}

function modalClaims(sourceFile: ts.SourceFile): ts.Node[] {
  const claims: ts.Node[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxAttribute(node) && node.name.getText(sourceFile) === 'aria-modal') {
      const value = node.initializer?.getText(sourceFile).replace(/[{}'"]/g, '');
      if (value !== 'false') claims.push(node);
    }
    if (
      ts.isPropertyAssignment(node) &&
      /^['"]aria-modal['"]$/.test(node.name.getText(sourceFile)) &&
      node.initializer.kind !== ts.SyntaxKind.FalseKeyword
    ) {
      claims.push(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sourceFile);
  return claims;
}

/**
 * The component that renders a modal: the outermost function around the claim, so a modal drawn
 * inside a render callback belongs to the component that owns the callback.
 */
function ownerOf(node: ts.Node): ts.Node {
  let owner: ts.Node = node.getSourceFile();
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) owner = current;
  }
  return owner;
}

function isConstantFalse(node: ts.Expression): boolean {
  const inner = ts.isParenthesizedExpression(node) ? node.expression : node;
  return (
    inner.kind === ts.SyntaxKind.FalseKeyword ||
    inner.kind === ts.SyntaxKind.NullKeyword ||
    (ts.isNumericLiteral(inner) && Number(inner.text) === 0)
  );
}

/** False for code a constant condition never runs: `if (false) ...`, `false && ...`. */
function isReachable(node: ts.Node, owner: ts.Node): boolean {
  for (
    let child = node, parent = node.parent;
    parent && child !== owner;
    child = parent, parent = parent.parent
  ) {
    if (
      ts.isIfStatement(parent) &&
      child === parent.thenStatement &&
      isConstantFalse(parent.expression)
    ) {
      return false;
    }
    if (
      ts.isConditionalExpression(parent) &&
      child === parent.whenTrue &&
      isConstantFalse(parent.condition)
    ) {
      return false;
    }
    if (
      ts.isBinaryExpression(parent) &&
      child === parent.right &&
      parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken &&
      isConstantFalse(parent.left)
    ) {
      return false;
    }
  }
  return true;
}

function nearestFunction(node: ts.Node): ts.Node {
  for (let current = node.parent; current; current = current.parent) {
    if (ts.isFunctionLike(current)) return current;
  }
  return node.getSourceFile();
}

function someDescendant(root: ts.Node, test: (node: ts.Node) => boolean): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (test(node)) found = true;
    else ts.forEachChild(node, visit);
  };
  visit(root);
  return found;
}

/**
 * The modal's own component calls the shared keyboard hook, as a hook is called: in its own body,
 * on a path that runs. A hook named in a comment or a string, called from another function, or
 * behind a constant false condition does not answer the keyboard for this modal.
 */
function ownsKeyboardContract(owner: ts.Node): boolean {
  return someDescendant(
    owner,
    (node) =>
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      KEYBOARD_CONTRACT_HOOKS.has(node.expression.text) &&
      nearestFunction(node) === owner &&
      isReachable(node, owner),
  );
}

/**
 * The modal's own component locks the page: it renders `<RemoveScroll>` or assigns
 * `<document>.body.style.overflow = 'hidden'`, in code that runs (an effect inside the component
 * counts; a comment, a string or a constant false branch does not).
 */
function locksScroll(owner: ts.Node): boolean {
  const sourceFile = owner.getSourceFile();
  return someDescendant(owner, (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      return node.tagName.getText(sourceFile) === 'RemoveScroll' && isReachable(node, owner);
    }
    return (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      BODY_OVERFLOW.test(node.left.getText(sourceFile).replace(/\s+/g, '').replace(/\?\./g, '.')) &&
      (ts.isStringLiteral(node.right) || ts.isNoSubstitutionTemplateLiteral(node.right)) &&
      node.right.text === 'hidden' &&
      isReachable(node, owner)
    );
  });
}

/** Files whose modal-owning components lack the proof, read from the syntax tree. */
function modalsWithout(file: string, text: string, proof: (owner: ts.Node) => boolean): boolean {
  const owners = new Set(modalClaims(parse(file, text)).map(ownerOf));
  return [...owners].some((owner) => !proof(owner));
}

function unlockedHandRolledModals(): string[] {
  const out: string[] = [];
  for (const root of HAND_ROLLED_ROOTS) {
    for (const file of sourceFiles(resolve(repoRoot, root))) {
      if (file.startsWith(primitivesDir)) continue;
      const text = readFileSync(file, 'utf8');
      if (!text.includes('aria-modal')) continue;
      if (modalsWithout(file, text, locksScroll)) out.push(relative(repoRoot, file));
    }
  }
  return out.sort();
}

function handRolledWebModalsWithoutKeyboardContract(): string[] {
  const out: string[] = [];
  for (const root of HAND_ROLLED_ROOTS.filter((path) => path.startsWith('apps/web/'))) {
    for (const file of sourceFiles(resolve(repoRoot, root))) {
      if (file.startsWith(primitivesDir)) continue;
      const text = readFileSync(file, 'utf8');
      if (!text.includes('aria-modal')) continue;
      if (modalsWithout(file, text, ownsKeyboardContract)) {
        out.push(relative(repoRoot, file));
      }
    }
  }
  return out.sort();
}

describe('a dialog drawn by hand takes the same lock or is recorded', () => {
  const found = unlockedHandRolledModals();

  it('adds no new hand-drawn modal without a scroll lock', () => {
    expect(found.filter((file) => !(file in UNLOCKED_HAND_ROLLED_MODALS))).toEqual([]);
  });

  it('drops an entry once its dialog is fixed or gone', () => {
    expect(
      Object.keys(UNLOCKED_HAND_ROLLED_MODALS).filter((file) => !found.includes(file)),
    ).toEqual([]);
  });

  it('records why each entry is still open', () => {
    for (const reason of Object.values(UNLOCKED_HAND_ROLLED_MODALS)) {
      expect(reason.length).toBeGreaterThan(20);
    }
  });
});

describe('a hand-drawn Web modal owns the dialog keyboard contract', () => {
  it('moves focus in, traps Tab, handles Escape and restores the opener through a shared hook', () => {
    expect(handRolledWebModalsWithoutKeyboardContract()).toEqual([]);
  });
});

// AUDIT-WEB-MODAL-WHOLE-FILE-MARKER-CREDIT-01: the proof is the modal's own executable control.
describe('modal proof is read from the code that renders the modal', () => {
  const modal = (body: string, extra = '') =>
    `${extra}\nexport function Panel() {\n${body}\n  return <div role="dialog" aria-modal="true" />;\n}\n`;
  const missingKeyboard = (text: string) =>
    modalsWithout('Fixture.tsx', text, ownsKeyboardContract);
  const missingLock = (text: string) => modalsWithout('Fixture.tsx', text, locksScroll);

  it('credits a keyboard hook the modal component calls', () => {
    expect(missingKeyboard(modal('  useDialogKeyboard(ref, { onClose });'))).toBe(false);
    expect(missingKeyboard(modal('  const dialog = useOverlayDialog({ open, onClose });'))).toBe(
      false,
    );
  });

  it('refuses a keyboard hook that is only named, unreachable or called elsewhere', () => {
    for (const text of [
      modal(''),
      modal('  // useDialogKeyboard(ref, { onClose });'),
      modal("  const unused = 'useDialogKeyboard(ref)';"),
      modal('  if (false) useDialogKeyboard(ref, { onClose });'),
      modal('', 'function Other() {\n  useDialogKeyboard(ref, { onClose });\n  return null;\n}'),
      modal('  const later = () => useDialogKeyboard(ref, { onClose });'),
    ]) {
      expect(missingKeyboard(text), text).toBe(true);
    }
  });

  it('credits a scroll lock the modal component applies', () => {
    expect(
      missingLock(
        modal("  useEffect(() => {\n    document.body.style.overflow = 'hidden';\n  }, []);"),
      ),
    ).toBe(false);
    expect(
      missingLock(
        modal("  useEffect(() => {\n    node.ownerDocument.body.style.overflow = 'hidden';\n  });"),
      ),
    ).toBe(false);
    expect(
      missingLock(
        'export function Panel() {\n  return <RemoveScroll><div aria-modal="true" /></RemoveScroll>;\n}\n',
      ),
    ).toBe(false);
  });

  it('refuses a scroll lock that is only named, unreachable or applied elsewhere', () => {
    for (const text of [
      modal(''),
      modal("  // document.body.style.overflow = 'hidden';"),
      modal('  const unused = "document.body.style.overflow = \'hidden\'";'),
      modal("  if (false) { document.body.style.overflow = 'hidden'; }"),
      modal('', "function Other() {\n  document.body.style.overflow = 'hidden';\n}"),
      modal("  useEffect(() => {\n    document.body.style.overflow = 'auto';\n  });"),
    ]) {
      expect(missingLock(text), text).toBe(true);
    }
  });

  it('a file with no modal claims needs neither proof', () => {
    const text = 'export function Panel() {\n  return <div aria-modal="false" />;\n}\n';
    expect(missingKeyboard(text)).toBe(false);
    expect(missingLock(text)).toBe(false);
  });
});
