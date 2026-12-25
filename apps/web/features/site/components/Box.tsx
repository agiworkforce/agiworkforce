import Link from 'next/link';
import type { ReactNode } from 'react';
import { Arrow } from './Action';

/**
 * One thing the product has, shown rather than described: a real piece of its interface that fades
 * into the box, then its name and one quieter sentence. With an address the whole box is the link.
 */
export function Box({
  name,
  href,
  children,
  words,
  whole = false,
  level: Heading = 'h3',
  className,
}: {
  name: string;
  href?: string;
  /** The piece of interface. It is an illustration, so assistive technology gets the words. */
  children?: ReactNode;
  words?: ReactNode;
  /** Shows the piece to its last line instead of letting it fade. */
  whole?: boolean;
  level?: 'h2' | 'h3';
  className?: string;
}) {
  return (
    <div className={['s-box', className].filter(Boolean).join(' ')}>
      {children ? (
        <div className="s-box-show" data-whole={whole || undefined} aria-hidden="true">
          {children}
        </div>
      ) : null}
      <div className="s-box-words">
        <div>
          <Heading>
            {href ? (
              <Link href={href} className="s-box-name">
                {name}.
              </Link>
            ) : (
              <span className="s-box-name">{name}.</span>
            )}
          </Heading>{' '}
          {words ? <p>{words}</p> : null}
        </div>
        {href ? (
          <span className="s-box-go" aria-hidden="true">
            <Arrow />
          </span>
        ) : null}
      </div>
    </div>
  );
}
