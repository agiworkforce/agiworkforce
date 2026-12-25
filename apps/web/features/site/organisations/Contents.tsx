import styles from './contents.module.css';

/** The parts of a long page in one line, so a reader can go straight to the one they came for. */
export function Contents({
  sections,
}: {
  sections: readonly { readonly label: string; readonly id: string }[];
}) {
  return (
    <nav className={styles['contents']} aria-label="Contents">
      <ol>
        {sections.map((section) => (
          <li key={section.id}>
            <a href={`#${section.id}`}>{section.label}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
