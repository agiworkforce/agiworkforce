'use client';

import { Download } from 'lucide-react';
import { CopyLine } from '@/features/site/components/CopyLine';
import styles from './export-reader.module.css';

type AuditEvent = Record<string, unknown> & { metadata: Record<string, unknown> };

const text = (value: unknown) => (Array.isArray(value) ? value.join(', ') : String(value ?? ''));

const FIELDS: readonly { name: string; read: (event: AuditEvent) => string }[] = [
  { name: 'createdAt', read: (event) => text(event['createdAt']) },
  { name: 'action', read: (event) => text(event['action']) },
  { name: 'outcome', read: (event) => text(event['outcome']) },
  { name: 'severity', read: (event) => text(event['severity']) },
  { name: 'actorUserId', read: (event) => text(event['actorUserId']) },
  { name: 'metadata.reason', read: (event) => text(event.metadata['reason']) },
  { name: 'metadata.changedKeys', read: (event) => text(event.metadata['changedKeys']) },
];

/**
 * The same two events three ways: field by field, as the raw lines of the file, and as the answer
 * to a one-line query. The file can be saved and the query run on it.
 */
export function ExportReader({
  caption,
  lines,
  filename,
  query,
  answer,
}: {
  caption: string;
  lines: readonly string[];
  filename: string;
  query: string;
  answer: readonly string[];
}) {
  const events = lines.map((line) => JSON.parse(line) as AuditEvent);

  const save = () => {
    const url = URL.createObjectURL(new Blob([`${lines.join('\n')}\n`], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <figure className={styles['reader']} aria-label={caption}>
      <table>
        <caption>{caption}</caption>
        <tbody>
          {FIELDS.map(({ name, read }) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {events.map((event, index) => (
                <td key={index} data-empty={read(event) ? undefined : true}>
                  {read(event) || 'not in this event'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className={styles['file']}>
        <p className={styles['name']}>
          <span>{filename}</span>
          <button type="button" className="s-btn" data-kind="line" data-size="small" onClick={save}>
            <Download size={16} aria-hidden="true" />
            Save these two rows
          </button>
        </p>
        <ol>
          {lines.map((line) => (
            <li key={line}>
              <code>{line}</code>
            </li>
          ))}
        </ol>
      </div>
      <div className={styles['query']}>
        <CopyLine command={query} label="Copy the query" />
        <pre>{answer.join('\n')}</pre>
      </div>
    </figure>
  );
}
