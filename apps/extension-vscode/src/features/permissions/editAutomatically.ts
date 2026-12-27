/**
 * VS Code's edit-only posture: Auto mode for edits, with every shell command asked about. It is
 * a variant of the `auto` agent mode, not a mode of its own, so it has no entry in
 * DEVELOPER_AGENT_MODE_LABELS. Every place that names the posture (the composer's mode menu,
 * the palette's mode picker, the Actions sheet) reads it from here.
 */
export const EDIT_AUTOMATICALLY_LABEL = 'Edit automatically';
export const EDIT_AUTOMATICALLY_HINT = 'Edits files, asks before every command';
export const EDIT_AUTOMATICALLY_DETAIL =
  'Apply ordinary edits automatically and ask before every shell command.';

/** A chat surface whose agent mode the palette can read and set. */
export interface AgentModeTarget {
  sessionAgentMode(): 'ask' | 'auto' | 'plan' | 'bypass';
  editsAutomatically(): boolean;
  chooseAgentMode(
    mode: 'ask' | 'auto' | 'plan' | 'bypass',
    editAutomatically: boolean,
  ): Promise<void>;
}
