import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PluginEntryIcon } from '../components/PluginEntryIcon';

const ENTRY = { id: 'slack', name: 'Slack', description: 'Messages', monogram: 'S' };
const OWN_ICON = '/api/connectors/directory/icon?id=slack';

function drawn(entry: Partial<typeof ENTRY> & { brandId?: string; iconUrl?: string }) {
  return render(<PluginEntryIcon section="connectors" entry={{ ...ENTRY, ...entry }} />).container;
}

describe('PluginEntryIcon', () => {
  it('takes the icon from our own address when the brand has no local mark', () => {
    const container = drawn({ brandId: 'slack', iconUrl: OWN_ICON });
    expect(container.querySelector('img')?.getAttribute('src')).toBe(OWN_ICON);
  });

  it('shows letters when there is neither a mark nor an icon', () => {
    const container = drawn({ brandId: 'slack' });
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('S');
  });

  it('prefers the local mark', () => {
    const container = drawn({ brandId: 'gmail', iconUrl: OWN_ICON });
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('svg path')).not.toBeNull();
  });
});
