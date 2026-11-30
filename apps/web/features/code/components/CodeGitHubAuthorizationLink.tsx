'use client';

import { useId } from 'react';
import { useDesktopHost } from '@/features/desktop-host';
import { CODE_COPY, githubInstallHref } from '../code-surface';
import styles from '../CloudCodePage.module.css';

interface CodeGitHubAuthorizationLinkProps {
  label: string;
  className?: string | undefined;
}

export function CodeGitHubAuthorizationLink({
  label,
  className,
}: CodeGitHubAuthorizationLinkProps) {
  const opensSeparateTab = useDesktopHost() === null;
  const helpId = useId();

  return (
    <>
      <a
        className={className}
        href={githubInstallHref()}
        target={opensSeparateTab ? '_blank' : undefined}
        rel={opensSeparateTab ? 'noopener noreferrer' : undefined}
        referrerPolicy={opensSeparateTab ? 'no-referrer' : undefined}
        aria-describedby={opensSeparateTab ? helpId : undefined}
      >
        {label}
      </a>
      {opensSeparateTab && (
        <span id={helpId} className={styles['formHelp']}>
          {CODE_COPY.githubSeparateTab}
        </span>
      )}
    </>
  );
}
