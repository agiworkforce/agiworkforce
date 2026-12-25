/** The approval prompt's six answers, in the order and words of apps/cli/src/tui/widgets/approval_overlay.rs. */
export const APPROVAL_CHOICES = [
  {
    key: 'y',
    label: 'Yes',
    help: 'Run it this once. Tab adds a note for the agent.',
    allows: true,
  },
  {
    key: 'n',
    label: 'No',
    help: 'Skip this call; the agent carries on. Tab adds a note saying what to do instead.',
    allows: false,
  },
  {
    key: 's',
    label: 'Allow Session',
    help: 'Allow it without asking again until this session ends.',
    allows: true,
  },
  {
    key: 'a',
    label: 'Always allow',
    help: 'Save a permanent rule: it runs without asking, now and in later sessions.',
    allows: true,
  },
  {
    key: 'd',
    label: 'Deny All',
    help: 'Refuse this and everything else the agent asks this turn.',
    allows: false,
  },
  {
    key: 't',
    label: 'Allow All',
    help: "Allow this and the rest of this turn's requests, except high-risk ones.",
    allows: true,
  },
] as const;

export const APPROVAL_KEYS = '←/→ move   Enter confirm   Tab note   Esc = No';
