import type { ComposerPasteDecision } from '../lib/largePaste';

export type ComposerSendShortcut = 'enter' | 'mod-enter';

export type ComposerCaretPosition = 'start' | 'end';

export type ComposerAttachmentPasteDecision = Exclude<ComposerPasteDecision, { kind: 'text' }>;

export interface ComposerCodePaste {
  text: string;
  language: string;
}

export interface ComposerMentionAttributes {
  id: string;
  label?: string | null;
}

export interface ComposerMentionCommit {
  insertMention: (attributes: ComposerMentionAttributes) => void;
  removeQuery: () => void;
}

export interface ComposerMentionMenuState {
  query: string;
  commit: ComposerMentionCommit;
}

export interface ComposerMentionMenuAdapter {
  onOpen?: (state: ComposerMentionMenuState) => void;
  onUpdate?: (state: ComposerMentionMenuState) => void;
  onClose?: () => void;
  onKeyDown?: (event: KeyboardEvent) => boolean;
}

export interface ComposerMentionConfig {
  menu: ComposerMentionMenuAdapter;
  renderText?: (attributes: ComposerMentionAttributes) => string;
}

export interface ComposerEditorHandle {
  setText: (text: string, caret?: ComposerCaretPosition) => void;
  insertText: (text: string) => void;
  appendText: (text: string) => void;
  clear: () => void;
  focus: (caret?: ComposerCaretPosition) => void;
  getText: () => string;
  isEmpty: () => boolean;
}

export interface ComposerEditorProps {
  ariaLabel: string;
  ariaDescribedBy?: string;
  placeholder?: string;
  disabled?: boolean;
  maxLength?: number;
  sendShortcut?: ComposerSendShortcut;
  className?: string;
  existingFileNames?: readonly string[];
  mention?: ComposerMentionConfig;
  onTextChange?: (text: string) => void;
  onSubmit?: () => void;
  onAlternateSubmit?: () => void;
  onFocusChange?: (focused: boolean) => void;
  /**
   * Return false when the host will not take the paste as an attachment; the
   * clipboard then lands in the editor as ordinary text instead of being lost.
   */
  onPasteDecision?: (decision: ComposerAttachmentPasteDecision) => boolean | void;
  onPasteCode?: (paste: ComposerCodePaste) => void;
  /**
   * A paste that would take the message past `maxLength`. The editor keeps it
   * out of the message whole, rather than letting the length limit drop it
   * without a word, and hands the clipboard text over so the host can say so
   * and keep it.
   */
  onPasteOverflow?: (text: string) => void;
  onDropFiles?: (files: readonly File[]) => void;
  isSlashMenuActive?: () => boolean;
  onSlashMenuKey?: (key: string) => boolean;
}
