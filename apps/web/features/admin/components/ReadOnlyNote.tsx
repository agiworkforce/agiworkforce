export const READ_ONLY_NOTE = 'You can read this. Changing it needs the CEO.';

/** Shown above a panel's controls when the signed-in role may read the setting but not change it. */
export default function ReadOnlyNote() {
  return <p className="text-sm text-muted-foreground">{READ_ONLY_NOTE}</p>;
}
