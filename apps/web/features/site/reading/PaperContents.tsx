'use client';

import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { splitNumber } from './sections';
import styles from './paper-contents.module.css';

/** The line across the screen a section has to pass to count as the one being read. */
const READING_LINE = '-22% 0px -72% 0px';

function Label({ text }: { text: string }) {
  const { number, rest } = splitNumber(text);
  if (!number) return <span className={styles['name']}>{text}</span>;
  return (
    <>
      <span className={styles['number']}>
        {number} <span>·</span>
      </span>{' '}
      <span className={styles['name']}>{rest}</span>
    </>
  );
}

/**
 * The contents of a long document. Beside the sheet it follows the reading; on a phone it is one
 * bar under the header that says where the reader is and opens into the list.
 */
export function PaperContents({
  sections,
  intro,
}: {
  sections: readonly { label: string; id: string }[];
  intro?: ReactNode;
}) {
  const listId = useId();
  const list = useRef<HTMLOListElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const reading = sections.find((section) => section.id === current);

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entered = entries.find((entry) => entry.isIntersecting);
        if (entered) setCurrent(entered.target.id);
      },
      { rootMargin: READING_LINE },
    );
    for (const { id } of sections) {
      const part = document.getElementById(id);
      if (part) observer.observe(part);
    }
    return () => observer.disconnect();
  }, [sections]);

  useEffect(() => {
    const box = list.current;
    const mark = box?.querySelector<HTMLElement>('[aria-current]');
    if (!box || !mark || box.scrollHeight <= box.clientHeight) return;
    const from = mark.offsetTop;
    if (from < box.scrollTop || from + mark.offsetHeight > box.scrollTop + box.clientHeight) {
      box.scrollTo({ top: from - box.clientHeight / 2 });
    }
  }, [current]);

  return (
    <nav
      className={styles['contents']}
      aria-label="Contents"
      data-open={open || undefined}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || !open) return;
        setOpen(false);
        toggle.current?.focus();
      }}
    >
      <p className={styles['heading']} aria-hidden="true">
        Contents
      </p>
      <button
        ref={toggle}
        type="button"
        className={styles['toggle']}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((was) => !was)}
      >
        <span>Contents</span>
        <span className={styles['here']}>{reading ? <Label text={reading.label} /> : null}</span>
        <ChevronDown aria-hidden="true" />
      </button>
      <div className={styles['panel']} id={listId}>
        {intro ? <p className={styles['intro']}>{intro}</p> : null}
        <ol ref={list} role="list">
          {sections.map((section) => (
            <li key={section.id}>
              <a
                href={`#${section.id}`}
                aria-current={current === section.id ? 'location' : undefined}
                onClick={() => setOpen(false)}
              >
                <Label text={section.label} />
              </a>
            </li>
          ))}
        </ol>
      </div>
    </nav>
  );
}
