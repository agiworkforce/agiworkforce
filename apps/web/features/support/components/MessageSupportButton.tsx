'use client';

import { MessageSupportLink } from './MessageSupportLink';

/** The site button form of Message support, for public page button rows. */
export function MessageSupportButton({
  variant = 'primary',
}: {
  variant?: 'primary' | 'secondary';
}) {
  return (
    <MessageSupportLink className="s-btn" variant={variant}>
      Message support
    </MessageSupportLink>
  );
}
