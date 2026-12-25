'use client';

import {
  createContext,
  useContext,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { CODE_COPY } from '../code-surface';
import styles from './CodeRail.module.css';

interface NeedsYouSlot {
  element: HTMLElement | null;
  setDeviceCount: (count: number) => void;
}

const NeedsYouContext = createContext<NeedsYouSlot | null>(null);

/**
 * The first group of the sidebar. The page hands the rail its sessions on this
 * device as one finished section, so that section puts its own waiting rows
 * here, with the menus and handlers they have everywhere else.
 */
export function CodeRailNeedsYou({
  cloudRows,
  cloudCount,
  children,
}: {
  cloudRows: ReactNode;
  cloudCount: number;
  children: ReactNode;
}) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  const [deviceCount, setDeviceCount] = useState(0);
  const headingId = useId();
  const count = deviceCount + cloudCount;
  const slot = useMemo(() => ({ element, setDeviceCount }), [element]);
  return (
    <NeedsYouContext.Provider value={slot}>
      <section
        aria-labelledby={headingId}
        hidden={count === 0}
        className={styles['section']}
        data-testid="code-rail-needs-you"
      >
        <h3 id={headingId} className={styles['heading']}>
          {CODE_COPY.needsYou}
          <span className={styles['count']}>{count}</span>
        </h3>
        <div ref={setElement} />
        {cloudRows}
      </section>
      {children}
    </NeedsYouContext.Provider>
  );
}

/** Shows rows in the sidebar's first group, or in place where there is no sidebar around them. */
export function NeedsYouRows({ count, children }: { count: number; children: ReactNode }) {
  const slot = useContext(NeedsYouContext);
  const setDeviceCount = slot?.setDeviceCount;
  useLayoutEffect(() => {
    if (!setDeviceCount) return;
    setDeviceCount(count);
    return () => setDeviceCount(0);
  }, [count, setDeviceCount]);
  if (count === 0) return null;
  if (slot === null) return children;
  return slot.element ? createPortal(children, slot.element) : null;
}
