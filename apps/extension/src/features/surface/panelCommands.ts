/** Manifest command names for the keyboard shortcuts beyond opening the panel. */
export const STOP_AGENT_COMMAND = 'stop_agent';
export const FOCUS_SIDE_PANEL_COMMAND = 'focus_side_panel';

/** Background-to-panel messages those shortcuts send. */
export const STOP_ACTIVE_TURN_MESSAGE = 'STOP_ACTIVE_TURN';
export const FOCUS_COMPOSER_MESSAGE = 'FOCUS_COMPOSER';

/**
 * A panel that was closed when the focus shortcut fired is still loading when the message goes out,
 * so the request is also left in session storage for a panel that boots within this window.
 */
export const FOCUS_COMPOSER_STORAGE_KEY = 'agi_focus_composer_at';
export const FOCUS_COMPOSER_WINDOW_MS = 5_000;
