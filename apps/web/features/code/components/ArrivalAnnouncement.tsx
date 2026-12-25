'use client';

import { useEffect, useRef, useState } from 'react';

const ARRIVAL_ANNOUNCE_DELAY_MS = 150;

/** Tells a screen reader that a prompt arrived. The region is there first, so the text is a change to it. */
export function ArrivalAnnouncement({ text }: { text: string }) {
  const [announced, setAnnounced] = useState('');
  const arrived = useRef(text);
  useEffect(() => {
    const timer = setTimeout(() => setAnnounced(arrived.current), ARRIVAL_ANNOUNCE_DELAY_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <span className="sr-only" aria-live="polite">
      {announced}
    </span>
  );
}
