import Link from 'next/link';
import type { ReactNode } from 'react';

export interface BentoTile {
  eyebrow?: string;
  title: string;
  body: string;
  href: string;
  visual?: ReactNode;
  span?: 1 | 2;
  cta?: string;
}

const DEFAULT_CTA = 'Explore';

export function Bento({ tiles, label }: { tiles: readonly BentoTile[]; label: string }) {
  return (
    <ul className="agi-ds-bento" aria-label={label}>
      {tiles.map((tile) => (
        <li className="agi-ds-bento-item" data-span={tile.span ?? 1} key={tile.title}>
          <Link href={tile.href} className="agi-ds-bento-tile">
            {tile.visual ? (
              <div className="agi-ds-bento-visual" aria-hidden="true">
                {tile.visual}
              </div>
            ) : null}
            <span className="agi-ds-bento-foot">
              <span className="agi-ds-bento-text">
                {tile.eyebrow ? <span className="agi-ds-bento-eyebrow">{tile.eyebrow}</span> : null}
                <span className="agi-ds-bento-title">{tile.title}</span>
                <span className="agi-ds-bento-body">{tile.body}</span>
              </span>
              <span className="agi-ds-bento-cta">{tile.cta ?? DEFAULT_CTA} →</span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
