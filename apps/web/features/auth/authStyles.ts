export const AUTH_MARK_SIZE = 22;
export const AUTH_PROVIDER_ICON_SIZE = 20;

const CONTROL = 'auth-control min-h-12 w-full';
const SECONDARY_TEXT = 'text-base leading-normal text-text-secondary';
const SMALL_SECONDARY_TEXT = 'text-[0.9375rem] leading-normal text-text-secondary';
const FINE_PRINT = 'text-sm leading-normal text-text-secondary';
export const AUTH_TEXTAREA_CLASS =
  'auth-field auth-field-long mt-2 w-full text-base text-text-primary placeholder:text-text-muted';
export const AUTH_OPTION_CLASS =
  'auth-option flex min-h-12 cursor-pointer items-center gap-3 text-base leading-snug text-text-primary';
const TOUCH_TARGET = 'inline-flex min-h-11 items-center';

export const AUTH_PAGE_CLASS = 'relative grid min-h-svh w-full px-4';
export const AUTH_BRAND_CLASS =
  'auth-inline mb-4 inline-flex min-h-11 items-center gap-2 self-start rounded-compact pe-1 text-[1.0625rem] font-semibold tracking-[-0.01em] text-text-primary';
export const AUTH_COLUMN_CLASS = 'auth-card flex w-full max-w-[27rem] flex-col bg-surface-elevated';
export const AUTH_HEADING_CLASS =
  'text-balance text-center text-[1.75rem] font-semibold leading-[1.15] tracking-[-0.036em] text-text-primary';
export const AUTH_DETAIL_CLASS = `mt-3 text-balance text-center ${SECONDARY_TEXT}`;
export const AUTH_LONG_DETAIL_CLASS = 'text-wrap text-start';
export const AUTH_BODY_CLASS = 'mt-6';
export const AUTH_TAIL_CLASS = 'auth-tail';
export const AUTH_LABEL_CLASS =
  'block text-[0.9375rem] font-medium leading-normal text-text-primary';
export const AUTH_FLOATING_LABEL_CLASS = 'auth-field-label';
export const AUTH_MUTED_LINE_CLASS = 'text-base leading-normal text-text-secondary';
export const AUTH_ERROR_CLASS = 'auth-note text-[0.9375rem] leading-normal text-danger-text';
export const AUTH_HINT_CLASS = `auth-note ${SMALL_SECONDARY_TEXT}`;
export const AUTH_FIELD_STACK_CLASS = 'mt-5';
export const AUTH_FIELD_AID_CLASS = 'mt-3 flex justify-end';
export const AUTH_CHECK_ROW_CLASS = `flex min-h-11 cursor-pointer items-start gap-3 ${SECONDARY_TEXT}`;
export const AUTH_CHECKBOX_CLASS = 'auth-checkbox mt-0.5 shrink-0 cursor-pointer';
export const AUTH_AGREEMENT_CLASS = 'auth-agreement leading-normal text-text-secondary';
export const AUTH_FINE_PRINT_LINK_CLASS =
  'auth-inline rounded-compact text-text-primary underline underline-offset-4';
const OPTIONAL_CHECK_ROW = `flex min-h-11 items-start gap-3 pt-2 pb-3 ${FINE_PRINT}`;
export const AUTH_OPTIONAL_CHECK_ROW_CLASS = `${OPTIONAL_CHECK_ROW} cursor-pointer`;
export const AUTH_HELD_CHECK_ROW_CLASS = `${OPTIONAL_CHECK_ROW} cursor-not-allowed`;
export const AUTH_OPTIONAL_CHECK_NOTE_CLASS = `auth-check-note pb-3 ${FINE_PRINT}`;
export const AUTH_OPTIONAL_CONSENT_CLASS = '-mb-3 flex flex-col';
export const AUTH_LINK_CLASS =
  'auth-inline rounded-compact text-accent-text underline underline-offset-4';
export const AUTH_STANDALONE_LINK_CLASS = `auth-inline ${TOUCH_TARGET} rounded-compact text-base font-medium text-accent-text underline-offset-4 hover:underline`;
export const AUTH_INPUT_CLASS =
  'auth-field w-full text-base text-text-primary placeholder:text-text-muted';
export const AUTH_FLOATING_INPUT_CLASS = `${AUTH_INPUT_CLASS} auth-field-float`;
const PRIMARY = `${CONTROL} inline-flex items-center justify-center gap-2 bg-[var(--auth-primary-fill)] px-4 text-base font-semibold text-[var(--auth-primary-on-fill)] hover:bg-[var(--auth-primary-fill-hover)] disabled:cursor-not-allowed`;
export const AUTH_PRIMARY_BUTTON_CLASS = `${PRIMARY} mt-5`;
export const AUTH_PROVIDER_BUTTON_CLASS = `${CONTROL} auth-provider relative inline-flex items-center justify-center gap-3 bg-[var(--auth-provider-fill)] px-4 text-base font-medium leading-snug text-text-primary hover:bg-[var(--auth-provider-fill-hover)] disabled:cursor-not-allowed disabled:opacity-60`;
export const AUTH_PROVIDER_LABEL_CLASS = 'text-center';
export const AUTH_ENTRY_CHOICES_CLASS =
  'grid grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))] gap-2.5';
export const AUTH_ENTRY_LOG_IN_CLASS = `${PRIMARY} relative`;
export const AUTH_ENTRY_SIGN_UP_CLASS = `${AUTH_PROVIDER_BUTTON_CLASS} font-semibold`;
export const AUTH_PROVIDER_STACK_CLASS = 'flex flex-col gap-2.5';
export const AUTH_PROVIDERS_AFTER_ACTION_CLASS = 'mt-4';
export const AUTH_DIVIDER_CLASS = 'my-5 flex items-center gap-4';
export const AUTH_DIVIDER_LABEL_CLASS = SMALL_SECONDARY_TEXT;
export const AUTH_RULE_CLASS = 'h-px w-full bg-rule';
export const AUTH_SWITCH_CLASS = `mt-1.5 ${SECONDARY_TEXT}`;
export const AUTH_QUIET_BUTTON_CLASS = `auth-inline ${TOUCH_TARGET} rounded-compact text-base font-medium text-accent-text underline-offset-4 transition-colors hover:underline disabled:opacity-50`;
export const AUTH_BESIDE_TEXT_BUTTON_CLASS = `${AUTH_QUIET_BUTTON_CLASS} -my-2.5`;
export const AUTH_COUNTDOWN_CLASS = `${TOUCH_TARGET} rounded-compact text-base text-text-secondary`;
export const AUTH_FOOTER_CLASS =
  '-mx-2 flex flex-wrap items-center justify-center gap-x-1 text-sm leading-normal text-text-secondary';
export const AUTH_FOOTER_BAR_CLASS = 'h-3.5 w-px bg-rule';
export const AUTH_FOOTER_LINK_CLASS =
  'auth-inline rounded-compact text-text-secondary underline-offset-4 hover:underline';
export const AUTH_FOOTER_NAV_LINK_CLASS = `${AUTH_FOOTER_LINK_CLASS} ${TOUCH_TARGET} px-2`;
export const AUTH_FIELD_AID_LINK_CLASS = `${AUTH_FOOTER_LINK_CLASS} ${TOUCH_TARGET} -my-2.5 text-base leading-normal underline`;
export const AUTH_CHECK_NOTE_CLASS = `auth-check-note pb-3 ${FINE_PRINT}`;
export const AUTH_OPTIONAL_ROW_CLASS = 'flex items-start justify-between gap-3';
export const AUTH_OPTIONAL_TAG_CLASS = `shrink-0 pt-2.5 ${FINE_PRINT}`;
export const AUTH_POLICY_LINKS_CLASS = `-mx-2 flex flex-wrap items-center justify-center gap-x-2 ${FINE_PRINT}`;
export const AUTH_STEP_LINKS_CLASS = 'mt-2 flex flex-wrap items-center justify-center gap-x-5';
export const AUTH_STATUS_CLASS = SMALL_SECONDARY_TEXT;
export const AUTH_STATUS_SPOKEN_CLASS = `auth-note ${AUTH_STATUS_CLASS}`;
export const AUTH_BADGE_CLASS =
  'absolute -top-3 end-4 whitespace-nowrap rounded-full border border-rule bg-surface-elevated px-2 py-0.5 text-sm font-medium leading-normal text-text-secondary';
export const AUTH_DETAIL_ROW_CLASS = 'flex flex-wrap justify-center items-center gap-x-2 gap-y-1';
