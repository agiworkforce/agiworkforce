'use client';

import * as React from 'react';
import { cn } from '../cn';
import { APPROVAL_BOX_CLASS, ApprovalAnswers } from './ApprovalQuestion';

export interface ApprovalCardRequest {
  id: string;
  name: string;
  detail?: string;
}

export interface ApprovalCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> {
  title: string;
  requests: readonly ApprovalCardRequest[];
  approveLabel: string;
  denyLabel: string;
  onApprove: () => void;
  onDeny: () => void;
  pending?: boolean;
  meta?: React.ReactNode;
  children?: React.ReactNode;
}

function ApprovalCard({
  title,
  requests,
  approveLabel,
  denyLabel,
  onApprove,
  onDeny,
  pending = false,
  meta,
  children,
  className,
  ...props
}: ApprovalCardProps) {
  return (
    <div
      role="group"
      aria-label={title}
      aria-busy={pending || undefined}
      className={cn(APPROVAL_BOX_CLASS, className)}
      {...props}
    >
      <p className="font-medium">{title}</p>
      {requests.length > 0 ? (
        <ul className="mt-2 space-y-1.5">
          {requests.map((request) => (
            <li key={request.id} className="min-w-0">
              <span className="block break-words">{request.name}</span>
              {request.detail ? (
                <span className="block break-words font-mono text-xs text-muted-foreground">
                  {request.detail}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {children}
      {meta ? <p className="mt-2 text-xs text-muted-foreground">{meta}</p> : null}
      <ApprovalAnswers
        className="mt-3"
        pending={pending}
        allow={{ label: approveLabel, onChoose: onApprove }}
        deny={{ label: denyLabel, onChoose: onDeny }}
      />
    </div>
  );
}
ApprovalCard.displayName = 'ApprovalCard';

export { ApprovalCard };
