'use client';

import { useUiTranslation } from '@agiworkforce/ui/i18n';

interface SkipLink {
  href: string;
  label: string;
}

interface SkipLinksProps {
  links?: SkipLink[];
}

export function SkipLinks({ links }: SkipLinksProps) {
  const { t } = useUiTranslation('common');
  const shown = links ?? [
    { href: '#main-content', label: t('skipToContent', 'Skip to main content') },
  ];
  return (
    <div className="sr-only focus-within:not-sr-only">
      <nav
        aria-label={t('skipLinks', 'Skip links')}
        className="fixed top-0 start-0 z-[var(--z-skip-link)] p-2"
      >
        <ul className="flex flex-col gap-2">
          {shown.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                className="inline-block px-4 py-2 text-sm font-semibold text-primary-foreground bg-primary rounded-md focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:ring-offset-background hover:bg-primary/90 transition-colors"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
