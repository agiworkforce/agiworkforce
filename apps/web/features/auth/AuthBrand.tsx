'use client';

import Link from 'next/link';
import { ENTRY_HOME_CLASS } from '@/features/site/entry/EntryBar';
import { AgiMark } from '@shared/components/agi/AgiMark';
import { usePageHref } from '@shared/components/layout/EmbeddedPage';

import { AUTH_BRAND_CLASS, AUTH_MARK_SIZE } from './authStyles';

const BRAND_NAME = 'AGI';
const HOME_HREF = '/';

/** In the bar the mark stands alone; inside an app window, which has no bar, it carries its name. */
export function AuthBrand({ inBar = false }: { inBar?: boolean }) {
  const href = usePageHref(HOME_HREF);
  if (inBar && href !== null) {
    return (
      <Link href={href} className={ENTRY_HOME_CLASS} aria-label={BRAND_NAME}>
        <AgiMark />
      </Link>
    );
  }
  const brand = (
    <>
      <AgiMark size={AUTH_MARK_SIZE} mono />
      <span>{BRAND_NAME}</span>
    </>
  );
  if (href === null) return <span className={AUTH_BRAND_CLASS}>{brand}</span>;
  return (
    <Link href={href} className={AUTH_BRAND_CLASS}>
      {brand}
    </Link>
  );
}
