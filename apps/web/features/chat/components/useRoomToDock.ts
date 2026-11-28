import { useEffect, useState, type RefObject } from 'react';
import { MIN_SIDE_PANEL_WIDTH } from '@agiworkforce/unified-chat';

export const MIN_CHAT_COLUMN_WIDTH = 320;

export function useRoomToDock(panelRef: RefObject<HTMLElement | null>, active: boolean): boolean {
  const [room, setRoom] = useState(true);

  useEffect(() => {
    const row = panelRef.current?.parentElement;
    if (!active || !row) return undefined;
    const measure = () => {
      const width = row.clientWidth;
      setRoom(width === 0 || width >= MIN_CHAT_COLUMN_WIDTH + MIN_SIDE_PANEL_WIDTH);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    return () => observer.disconnect();
  }, [panelRef, active]);

  return room;
}
