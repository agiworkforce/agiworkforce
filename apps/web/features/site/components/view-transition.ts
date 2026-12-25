import * as React from 'react';

function Still({ children }: React.ViewTransitionProps) {
  return children;
}

/**
 * React's view transition where the running React has it. The build of React that Next.js serves
 * does; the published one that unit tests load may not, and there the content simply stands still.
 */
export const ViewTransition: React.ComponentType<React.ViewTransitionProps> =
  (React as { ViewTransition?: React.ComponentType<React.ViewTransitionProps> }).ViewTransition ??
  Still;
