'use client';

import Link from 'next/link';
import * as Tabs from '@radix-ui/react-tabs';
import { useState, type ReactNode } from 'react';

export interface SurfaceTab {
  readonly id: string;
  readonly name: string;
  readonly tagline: string;
  readonly body: string;
  readonly capabilities: readonly string[];
  readonly platforms: string;
  readonly status: string;
  readonly href: string;
  readonly visual: ReactNode;
}

/** Every panel stays in the served HTML, so a reader without scripts loses nothing but the switch. */
export function SurfaceTabs({ label, items }: { label: string; items: readonly SurfaceTab[] }) {
  const [active, setActive] = useState(items[0]?.id ?? '');

  return (
    <Tabs.Root className="agi-home-tabs" data-wide="" value={active} onValueChange={setActive}>
      <Tabs.List className="agi-home-tablist" aria-label={label}>
        {items.map((item) => (
          <Tabs.Trigger className="agi-home-tab" value={item.id} key={item.id}>
            <span className="agi-home-tab-name">{item.name}</span>
            <span className="agi-home-tab-status">{item.status}</span>
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {items.map((item) => (
        <Tabs.Content
          className="agi-home-panel"
          value={item.id}
          key={item.id}
          forceMount
          hidden={item.id !== active}
        >
          <div className="agi-home-panel-copy">
            <h3 className="agi-home-panel-title">{item.tagline}</h3>
            <p>{item.body}</p>
            <ul className="agi-ds-points">
              {item.capabilities.map((capability) => (
                <li key={capability}>{capability}</li>
              ))}
            </ul>
            <p className="agi-home-panel-meta">{item.platforms}</p>
            <Link href={item.href} className="agi-fl-cta agi-fl-cta--secondary">
              About {item.name}
            </Link>
          </div>
          <div className="agi-home-panel-visual" data-nosnippet="">
            {item.visual}
          </div>
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
