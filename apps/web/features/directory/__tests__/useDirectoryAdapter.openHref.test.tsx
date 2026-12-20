import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDirectoryAdapter } from '../hooks/useDirectoryAdapter';

type NavigationModule = typeof import('next/navigation');
type SkillsCatalogModule = typeof import('@features/skills/services/skills-catalog');
type CsrfModule = typeof import('@/lib/client/csrf');
type ConnectorConsentDialogModule =
  typeof import('@/features/connectors/components/ConnectorConsentDialog');

vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/chat',
}));

vi.mock('@features/skills/services/skills-catalog', async (importOriginal) => ({
  ...(await importOriginal<SkillsCatalogModule>()),
  invalidateSkillsCatalog: vi.fn(),
}));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  getCsrfToken: vi.fn().mockResolvedValue('token'),
}));

vi.mock('@/features/connectors/components/ConnectorConsentDialog', async (importOriginal) => ({
  ...(await importOriginal<ConnectorConsentDialogModule>()),
  askConnectorConsent: vi.fn(),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

function openHrefOf() {
  const { result } = renderHook(() => useDirectoryAdapter());
  const openHref = result.current.openHref;
  expect(openHref).toBeDefined();
  return openHref as (href: string) => void;
}

describe('useDirectoryAdapter · openHref', () => {
  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['host-less', 'example.com/publisher'],
    ['protocol-relative', '//attacker.example/publisher'],
    ['backslash protocol-relative', '/\\attacker.example/publisher'],
  ])('opens nothing for a %s publisher url from a plugin manifest', (_, href) => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openHrefOf()(href);
    expect(open).not.toHaveBeenCalled();
  });

  it('opens an https publisher url at its address as written', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openHrefOf()('https://example.org/publisher?id=7');
    expect(open).toHaveBeenCalledWith(
      'https://example.org/publisher?id=7',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('still opens a page of this app by its path', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    openHrefOf()('/docs');
    expect(open).toHaveBeenCalledWith('/docs', '_blank', 'noopener,noreferrer');
  });
});
