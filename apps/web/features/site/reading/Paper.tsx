import {
  Children,
  Fragment,
  isValidElement,
  type ComponentProps,
  type ReactElement,
  type ReactNode,
} from 'react';
import { PageLink, UnlessEmbedded } from '@shared/components/layout/EmbeddedPage';
import { SitePage } from '../components/SitePage';
import { PaperContents } from './PaperContents';
import { PaperTools } from './PaperTools';
import { sectionId, sectionLabel, splitNumber, type PaperSection } from './sections';
import styles from './paper.module.css';

const CONTENTS_FROM = 2;

/** A document to read, search and print: its contents beside a sheet of paper. */
export function Paper({ children, contact }: { children: ReactNode; contact?: boolean }) {
  return (
    <SitePage contact={contact}>
      <div className={styles['paper']}>{children}</div>
    </SitePage>
  );
}

export interface PaperCta {
  href: string;
  label: string;
  variant?: 'primary' | 'secondary';
}

export function PaperHead({
  id,
  anchor,
  eyebrow,
  title,
  lede,
  ctas = [],
  children,
}: {
  id: string;
  /** An address other pages may already link to. */
  anchor?: string;
  /** The shelf the document stands on. */
  eyebrow?: ReactNode;
  title: string;
  lede: ReactNode;
  ctas?: readonly PaperCta[];
  children?: ReactNode;
}) {
  return (
    <section
      id={anchor}
      className={`s-wrap ${styles['head']}`}
      aria-labelledby={id}
      data-paper-head=""
    >
      {eyebrow ? (
        <p className={styles['shelf']} data-paper-label="">
          {eyebrow}
        </p>
      ) : null}
      <div className={styles['title']}>
        <h1 className="s-hero" id={id}>
          {title}
        </h1>
        <p className={`s-lead ${styles['lede']}`}>{lede}</p>
        {children}
        {ctas.length > 0 ? (
          <DocActions>
            {ctas.map((cta) => (
              <DocAction href={cta.href} main={cta.variant !== 'secondary'} key={cta.href}>
                {cta.label}
              </DocAction>
            ))}
          </DocActions>
        ) : null}
      </div>
    </section>
  );
}

/** The sheet and what stands beside it. Without `sections` the contents are its own headings. */
export function PaperBody({
  sections,
  intro,
  children,
}: {
  sections?: readonly PaperSection[];
  intro?: ReactNode;
  children: ReactNode;
}) {
  const contents = (sections ?? headingsOf(children)).map((section) => ({
    id: sectionId(section),
    label: sectionLabel(section),
  }));
  return (
    <div className={`s-wrap ${styles['body']}`}>
      <div className={styles['rail']}>
        {contents.length >= CONTENTS_FROM ? (
          <PaperContents sections={contents} intro={intro} />
        ) : null}
        <UnlessEmbedded>
          <PaperTools />
        </UnlessEmbedded>
      </div>
      <div className={styles['sheet']}>{children}</div>
    </div>
  );
}

export function Clause({
  id,
  labelledBy,
  children,
  ...rest
}: { labelledBy?: string } & ComponentProps<'section'>) {
  return (
    <section id={id} aria-labelledby={labelledBy} className={styles['clause']} {...rest}>
      {children}
    </section>
  );
}

/** A leading section number hangs in the margin; it stays part of the heading's text. */
export function ClauseTitle({ id, children }: { id?: string; children: ReactNode }) {
  const text = plainText(children);
  const { number, rest } = splitNumber(text);
  return (
    <h2 id={id}>
      {number ? (
        <>
          <span className={styles['number']}>
            {number} <span>·</span>
          </span>{' '}
          {rest}
        </>
      ) : (
        children
      )}
    </h2>
  );
}

export function ClauseLabel({ children }: { children: ReactNode }) {
  return (
    <p className={styles['label']} data-paper-label="">
      {children}
    </p>
  );
}

export interface LedgerRow {
  label: ReactNode;
  value: ReactNode;
  /** For what is not in force or not measured yet. */
  quiet?: boolean;
}

/** A name and what is agreed about it, one row each. */
export function Terms({ rows, caption }: { rows: readonly LedgerRow[]; caption?: string }) {
  return (
    <ul className={styles['terms']} role="list" aria-label={caption} data-rows="">
      {rows.map((row, index) => (
        <li key={index}>
          <div data-row-label="">{row.label}</div>
          <div data-row-value="" data-quiet={row.quiet || undefined}>
            {row.value}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** A value written as lines, cut at its breaks. */
function linesOf(value: ReactNode): ReactNode[][] {
  const children =
    isValidElement<{ children?: ReactNode }>(value) && value.type === Fragment
      ? value.props.children
      : value;
  const lines: ReactNode[][] = [[]];
  for (const child of Children.toArray(children)) {
    if (isValidElement(child) && child.type === 'br') lines.push([]);
    else lines.at(-1)?.push(child);
  }
  return lines;
}

function Lines({ lines }: { lines: ReactNode[][] }) {
  return lines.map((line, index) => (
    <Fragment key={index}>
      {index > 0 ? <br /> : null}
      {line}
    </Fragment>
  ));
}

/** Purposes and the legal basis of each: the last line of a value is its basis. */
export function BasisTable({
  rows,
  caption,
  purposeHeading,
  basisHeading,
}: {
  rows: readonly LedgerRow[];
  caption: string;
  purposeHeading: string;
  basisHeading: string;
}) {
  return (
    <div className={styles['basis']}>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col" colSpan={2}>
              {purposeHeading}
            </th>
            <th scope="col">{basisHeading}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => {
            const lines = linesOf(row.value);
            return (
              <tr key={index}>
                <th scope="row">{row.label}</th>
                <td>
                  <Lines lines={lines.slice(0, -1)} />
                </td>
                <td>
                  <Lines lines={lines.slice(-1)} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Short titled notes, one under the other. */
export function Notes({
  items,
}: {
  items: readonly { meta?: string; title: string; body: ReactNode }[];
}) {
  return (
    <div className={styles['notes']}>
      {items.map((item) => (
        <div key={item.title}>
          {item.meta ? <ClauseLabel>{item.meta}</ClauseLabel> : null}
          <h3>{item.title}</h3>
          <p>{item.body}</p>
        </div>
      ))}
    </div>
  );
}

/** A passage set apart from the clause around it. */
export function Inset({ children, ...rest }: ComponentProps<'div'>) {
  return (
    <div className={styles['inset']} {...rest}>
      {children}
    </div>
  );
}

/** A row of ways on. Named, it is a landmark of its own. */
export function DocActions({ label, children }: { label?: string; children: ReactNode }) {
  const Row = label ? 'nav' : 'div';
  return (
    <Row aria-label={label} className={`s-actions ${styles['actions']}`} data-paper-actions="">
      {children}
    </Row>
  );
}

export function DocAction({
  href,
  main = false,
  children,
}: {
  href: string;
  main?: boolean;
  children: ReactNode;
}) {
  return (
    <PageLink
      href={href}
      className="s-btn"
      data-kind={main ? 'solid' : 'line'}
      data-size={main ? undefined : 'small'}
      omitWhenEmbedded
    >
      {children}
    </PageLink>
  );
}

function plainText(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(plainText).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return plainText(node.props.children);
  return '';
}

type WithChildren = ReactElement<{ id?: string; children?: ReactNode }>;

function findTitle(node: ReactNode): WithChildren | null {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ id?: string; children?: ReactNode }>(child)) continue;
    if (child.type === ClauseTitle) return child;
    const inside = findTitle(child.props.children);
    if (inside) return inside;
  }
  return null;
}

function headingsOf(children: ReactNode): PaperSection[] {
  return Children.toArray(children).flatMap((child): PaperSection[] => {
    if (!isValidElement<{ id?: string; children?: ReactNode }>(child)) return [];
    if (child.type === Fragment) return headingsOf(child.props.children);
    const title = findTitle(child);
    const id = child.props.id ?? title?.props.id;
    if (!title || !id) return [];
    return [{ label: plainText(title.props.children).trim().replace(/\.$/, ''), id }];
  });
}
