import { useEffect, useRef, type ReactNode } from 'react';

import {
  AUTH_BODY_CLASS,
  AUTH_HEADING_CLASS,
  AUTH_MUTED_LINE_CLASS,
  AUTH_TAIL_CLASS,
  AUTH_TAIL_RULE_CLASS,
} from './authStyles';

export function AuthStepFrame({
  heading,
  detail,
  children,
  footer,
  focusHeading = false,
}: {
  heading: string;
  detail?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  focusHeading?: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (focusHeading) headingRef.current?.focus();
  }, [focusHeading]);

  return (
    <div className="flex w-full flex-1 flex-col">
      <h1 ref={headingRef} tabIndex={focusHeading ? -1 : undefined} className={AUTH_HEADING_CLASS}>
        {heading}
      </h1>
      {detail ? <div className={`mt-3 ${AUTH_MUTED_LINE_CLASS}`}>{detail}</div> : null}
      <div className={AUTH_BODY_CLASS}>{children}</div>
      {footer ? (
        <div className={AUTH_TAIL_CLASS}>
          <div className={AUTH_TAIL_RULE_CLASS}>{footer}</div>
        </div>
      ) : null}
    </div>
  );
}
