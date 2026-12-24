import { Ledger, LinkRows, TitledSection } from './system';

export interface FeatureItem {
  title: string;
  body: string;
}

export interface RouteItem {
  title: string;
  body: string;
  href: string;
}

export interface LedgerRow {
  k: string;
  v: string;
}

function headingId(title: string): string {
  return `agi-${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')}-title`;
}

export function FeatureGrid({ title, items }: { title: string; items: readonly FeatureItem[] }) {
  return (
    <TitledSection id={headingId(title)} title={title}>
      <div className="agi-ds-grid-2">
        {items.map((item) => (
          <article className="agi-ds-card" key={item.title}>
            <h3 className="agi-ds-h3">{item.title}</h3>
            <p className="agi-ds-prose" data-size="sm">
              {item.body}
            </p>
          </article>
        ))}
      </div>
    </TitledSection>
  );
}

export function LedgerSection({ title, rows }: { title: string; rows: readonly LedgerRow[] }) {
  return (
    <TitledSection id={headingId(title)} title={title}>
      <Ledger caption={title} rows={rows.map((row) => ({ label: row.k, value: row.v }))} />
    </TitledSection>
  );
}

export function RouteMap({ title, routes }: { title: string; routes: readonly RouteItem[] }) {
  return (
    <TitledSection id={headingId(title)} title={title}>
      <LinkRows rows={routes} />
    </TitledSection>
  );
}
