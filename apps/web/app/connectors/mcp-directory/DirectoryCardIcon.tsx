'use client';

import { useEffect, useRef, useState } from 'react';
import styles from '@/features/site/organisations/directory.module.css';

interface DirectoryCardIconProps {
  readonly src: string;
  readonly monogram: string;
}

export function DirectoryMonogram({ children }: { readonly children: string }) {
  return (
    <span className={`s-tile ${styles['icon']}`} aria-hidden>
      {children}
    </span>
  );
}

export function DirectoryCardIcon({ src, monogram }: DirectoryCardIconProps) {
  const [failed, setFailed] = useState(false);
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = imageRef.current;
    if (image && image.complete && image.naturalWidth === 0) setFailed(true);
  }, []);

  if (failed) {
    return <DirectoryMonogram>{monogram}</DirectoryMonogram>;
  }

  return (
    <span className={`s-tile ${styles['icon']}`}>
      <img
        ref={imageRef}
        src={src}
        alt=""
        width={24}
        height={24}
        loading="lazy"
        decoding="async"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
