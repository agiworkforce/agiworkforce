const SUPPORT_CASE_PATH = '/admin/support?case=';

/** The case in the support desk. */
export function supportCaseHref(ticketId: string): string {
  return `${SUPPORT_CASE_PATH}${encodeURIComponent(ticketId)}`;
}
