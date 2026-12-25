import Link from 'next/link';
import { Fragment, type ReactNode } from 'react';

import { ClauseLabel, ClauseTitle, Terms } from '@/features/site/reading/Paper';
import type { PaperSection } from '@/features/site/reading/sections';
import type { PolicyBlock, PolicySegment } from '@/lib/legal/policy-archive';

function segmentNode(segment: PolicySegment, key: number): ReactNode {
  if (segment.text === '\n') return <br key={key} />;
  let node: ReactNode = segment.text;
  if (segment.code) node = <code>{node}</code>;
  if (segment.em) node = <em>{node}</em>;
  if (segment.strong) node = <strong>{node}</strong>;
  if (segment.href?.startsWith('/')) {
    return (
      <Link key={key} href={segment.href}>
        {node}
      </Link>
    );
  }
  if (segment.href) {
    return (
      <a key={key} href={segment.href}>
        {node}
      </a>
    );
  }
  return <Fragment key={key}>{node}</Fragment>;
}

function Segments({ segments }: { segments: readonly PolicySegment[] }) {
  return <>{segments.map(segmentNode)}</>;
}

function headingText(segments: readonly PolicySegment[]): string {
  return segments.map((segment) => segment.text).join('');
}

/** The sections of an archived text, for the contents beside it. */
export function archivedSections(blocks: readonly PolicyBlock[]): PaperSection[] {
  return blocks.flatMap((block) =>
    block.type === 'heading' && block.level === 2 && block.anchor
      ? [{ label: headingText(block.content), id: block.anchor }]
      : [],
  );
}

function ArchivedBlock({ block }: { block: PolicyBlock }) {
  switch (block.type) {
    case 'heading':
      return block.level <= 2 ? (
        <ClauseTitle id={block.anchor}>{headingText(block.content)}</ClauseTitle>
      ) : (
        <h3 id={block.anchor}>
          <Segments segments={block.content} />
        </h3>
      );
    case 'paragraph':
      return (
        <p>
          <Segments segments={block.content} />
        </p>
      );
    case 'eyebrow':
      return (
        <ClauseLabel>
          <Segments segments={block.content} />
        </ClauseLabel>
      );
    case 'list':
      return (
        <ul>
          {block.items.map((item, index) => (
            <li key={index}>
              <Segments segments={item} />
            </li>
          ))}
        </ul>
      );
    case 'rows':
      return (
        <Terms
          {...(block.caption ? { caption: block.caption } : {})}
          rows={block.rows.map((row) => ({
            label: <Segments segments={row.label} />,
            value: <Segments segments={row.value} />,
          }))}
        />
      );
    case 'table':
      return (
        <Terms
          rows={block.rows.map((cells) => ({
            label: <Segments segments={cells[0] ?? []} />,
            value: (
              <>
                {cells.slice(1).map((cell, index) => (
                  <div key={index}>
                    {block.header[index + 1] ? `${block.header[index + 1]}: ` : null}
                    <Segments segments={cell} />
                  </div>
                ))}
              </>
            ),
          }))}
        />
      );
  }
}

export function ArchivedPolicyBody({ blocks }: { blocks: readonly PolicyBlock[] }) {
  const titleAt = blocks.findIndex((block) => block.type === 'heading' && block.level === 1);
  return (
    <>
      {blocks.slice(titleAt + 1).map((block, index) => (
        <ArchivedBlock key={index} block={block} />
      ))}
    </>
  );
}
