'use client';

import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Upload } from '@agiworkforce/icons';
import { MAX_CHAT_ATTACHMENT_COUNT } from '@agiworkforce/cloud-contracts';
import { cn } from '@shared/lib/utils';

/**
 * An element that takes file drops itself (a project's Sources or Knowledge
 * zone) carries `data-file-drop-zone`. The composer listens on the whole window,
 * so it stands aside while a drag is over one: no overlay, and the drop stays
 * with the zone instead of also landing in the chat draft.
 */
const FILE_DROP_ZONE_SELECTOR = '[data-file-drop-zone]';

function overFileDropZone(event: DragEvent): boolean {
  return event.target instanceof Element && event.target.closest(FILE_DROP_ZONE_SELECTOR) !== null;
}

interface DragDropOverlayProps {
  onDrop: (files: File[]) => void;
  maxFiles?: number;
  className?: string;
}

export function DragDropOverlay({
  onDrop,
  maxFiles = MAX_CHAT_ATTACHMENT_COUNT,
  className,
}: DragDropOverlayProps) {
  const [isDragging, setIsDragging] = useState(false);
  const dragDepth = useRef(0);

  useEffect(() => {
    const handleDragEnter = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      dragDepth.current += 1;
      if (overFileDropZone(e)) {
        setIsDragging(false);
        return;
      }
      e.preventDefault();
      setIsDragging(true);
    };

    const handleDragLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setIsDragging(false);
    };

    const handleDragOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      if (overFileDropZone(e)) {
        setIsDragging(false);
        return;
      }
      e.preventDefault();
      setIsDragging(true);
    };

    const handleDrop = (e: DragEvent) => {
      setIsDragging(false);
      dragDepth.current = 0;
      if (overFileDropZone(e)) return;
      e.preventDefault();

      const files = Array.from(e.dataTransfer?.files || []);
      // Every dropped file goes to the attachment hook, which owns the limit
      // and names what it refused; truncating here dropped the extras silently.
      if (files.length > 0) {
        onDrop(files);
      }
    };

    window.addEventListener('dragenter', handleDragEnter);
    window.addEventListener('dragleave', handleDragLeave);
    window.addEventListener('dragover', handleDragOver);
    window.addEventListener('drop', handleDrop);

    return () => {
      window.removeEventListener('dragenter', handleDragEnter);
      window.removeEventListener('dragleave', handleDragLeave);
      window.removeEventListener('dragover', handleDragOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [onDrop]);

  return (
    <AnimatePresence>
      {isDragging && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className={cn(
            'pointer-events-none fixed inset-0 z-[var(--z-modal)] flex items-center justify-center bg-[var(--scrim)]',
            className,
          )}
        >
          <motion.div
            initial={{ scale: 0.85, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.85, opacity: 0 }}
            transition={{ type: 'spring', damping: 20, stiffness: 300 }}
            className="relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-primary bg-card p-12 shadow-e4"
          >
            <div className="mb-6">
              <Upload className="h-16 w-16 text-primary" />
            </div>

            <div className="text-center">
              <h3 className="mb-1 text-h2 text-foreground">Drop files here</h3>
              <p className="text-sm text-muted-foreground">Release to attach to your message</p>
              {maxFiles > 1 && (
                <p className="text-xs text-muted-foreground">Up to {maxFiles} files</p>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
