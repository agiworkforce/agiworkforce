import { capabilityNote, type ServedCapability } from '@/lib/served-capabilities';
import styles from './service-note.module.css';

/** What is true beside a claim today, from the catalog. Nothing while the claim stands on its own. */
export function ServiceNote({ capability }: { capability: ServedCapability }) {
  const note = capabilityNote(capability);
  return note ? (
    <p role="note" className={styles['note']}>
      {note}
    </p>
  ) : null;
}
