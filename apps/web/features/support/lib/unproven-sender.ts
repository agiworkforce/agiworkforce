import type { SupportUnprovenVia } from '@agiworkforce/cloud-contracts/support';

/** What the messenger says of words nobody signed in wrote, in place of "You". */
export const UNPROVEN_SENDER: Readonly<Record<SupportUnprovenVia, string>> = {
  access_link: 'Sent from an email link',
  signed_out: 'Sent while signed out',
};
