'use client';

import { MessageSupportLink } from './MessageSupportLink';

/** The design-system button form of Message support, for public page button rows. */
export function MessageSupportButton({
  variant = 'primary',
}: {
  variant?: 'primary' | 'secondary';
}) {
  return (
    <MessageSupportLink className="agi-ds-btn" variant={variant}>
      Message support
    </MessageSupportLink>
  );
}
