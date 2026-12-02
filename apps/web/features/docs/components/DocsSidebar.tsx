'use client';

import { useSyncExternalStore } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import { safePlatform } from '@shared/utils/browser-utils';
import type { DocsNavGroup } from '../lib/docs-nav';

const subscribeToPlatform = () => () => {};
const readShortcutHint = () => (safePlatform.isMac() ? '⌘K' : 'Ctrl K');
const readServerShortcutHint = () => null;

export function DocsSidebar({
  groups,
  onSearch,
  label = 'Documentation',
}: {
  groups: readonly DocsNavGroup[];
  onSearch: () => void;
  label?: string;
}) {
  const noun = label.toLowerCase();
  const pathname = usePathname();
  const shortcutHint = useSyncExternalStore(
    subscribeToPlatform,
    readShortcutHint,
    readServerShortcutHint,
  );

  return (
    <nav aria-label={`${label} pages`}>
      <div className="dx-search">
        <button
          type="button"
          className="dx-search-button"
          onClick={onSearch}
          aria-haspopup="dialog"
          aria-keyshortcuts="Meta+K Control+K"
        >
          <Search aria-hidden="true" />
          <span>{`Search ${noun}`}</span>
          {shortcutHint ? (
            <kbd className="dx-search-kbd" aria-hidden="true">
              {shortcutHint}
            </kbd>
          ) : null}
        </button>
      </div>
      {groups.map((group) => (
        <div key={group.id} className="dx-nav-group">
          <p className="dx-nav-label">{group.label}</p>
          <ul className="dx-nav-list">
            {group.links.map((link) => (
              <li key={link.href}>
                <Link
                  href={link.href}
                  className="dx-nav-link"
                  aria-current={pathname === link.href ? 'page' : undefined}
                >
                  {link.title}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}
