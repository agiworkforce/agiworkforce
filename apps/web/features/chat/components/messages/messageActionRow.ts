export const ACTION_BUTTON_SIZE =
  'h-7 w-7 shrink-0 touch-manipulation pointer-coarse:h-11 pointer-coarse:w-11';

export const ACTION_ROW_MIN_HEIGHT = 'min-h-7 pointer-coarse:min-h-11';

/** Pulls the first icon, not its button, to the left edge of the answer's text. */
export const ACTION_ROW_TEXT_EDGE = '-ms-1.5 pointer-coarse:-ms-3.5';

export const ACTION_ICON_SIZE = 'h-4 w-4';

/** Same size, applied to a control whose icon this file's host cannot reach. */
export const ACTION_ICON_SIZE_DESCENDANT = '[&_svg]:h-4 [&_svg]:w-4';

export const ACTION_BUTTON_TONE =
  'text-[var(--chat-text-muted)] hover:text-[var(--chat-text-primary)]';
