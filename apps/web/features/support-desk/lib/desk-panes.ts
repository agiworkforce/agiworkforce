/** The desk's lists that are not views of the case inbox, in rail order. */
export const DESK_PANES = ['live', 'conversations', 'feedback', 'review', 'metrics'] as const;
export type DeskPane = (typeof DESK_PANES)[number];

export const DESK_PANE_LABEL: Readonly<Record<DeskPane, string>> = {
  live: 'With the assistant now',
  conversations: 'All conversations',
  feedback: 'Reports and feedback',
  review: 'Review',
  metrics: 'Metrics',
};

/** The page of refund requests, listed after the panes. */
export const REFUND_DECISIONS_LABEL = 'Refund decisions';
