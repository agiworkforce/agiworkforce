'use client';

import { useId, type ReactNode } from 'react';
import { cn } from '@shared/lib/utils';
import { useDesktopHost } from '@/features/desktop-host';
import { CODE_COPY, githubInstallHref } from '../code-surface';
import styles from '../CloudCodePage.module.css';

interface CodeGitHubAuthorizationLinkProps {
  label: string;
  icon?: ReactNode;
  className?: string | undefined;
  helpClassName?: string | undefined;
  onClick?: (() => void) | undefined;
}

export function CodeGitHubAuthorizationLink({
  label,
  icon,
  className,
  helpClassName,
  onClick,
}: CodeGitHubAuthorizationLinkProps) {
  const opensSeparateTab = useDesktopHost() === null;
  const helpId = useId();

  return (
    <>
      <a
        className={className}
        href={githubInstallHref()}
        onClick={onClick}
        target={opensSeparateTab ? '_blank' : undefined}
        rel={opensSeparateTab ? 'noopener noreferrer' : undefined}
        referrerPolicy={opensSeparateTab ? 'no-referrer' : undefined}
        aria-describedby={opensSeparateTab ? helpId : undefined}
      >
        {icon}
        {label}
      </a>
      {opensSeparateTab && (
        <span id={helpId} className={cn(styles['formHelp'], helpClassName)}>
          {CODE_COPY.githubSeparateTab}
        </span>
      )}
    </>
  );
}
