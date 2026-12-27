import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { CONNECTORS } from '../../data/connectors';
import { OfficialConnectorLogo } from '../OfficialConnectorLogo';

const OWN_ADDRESS = /^\/(?!\/)/;

describe('OfficialConnectorLogo', () => {
  it('asks no other company for a picture, for any connector of the catalogue', () => {
    const { container } = render(
      <>
        {CONNECTORS.map((connector) => (
          <OfficialConnectorLogo key={connector.id} connector={connector} />
        ))}
      </>,
    );
    const foreign = [...container.querySelectorAll('img')]
      .map((image) => image.getAttribute('src') ?? '')
      .filter((address) => !OWN_ADDRESS.test(address));
    expect(CONNECTORS.length).toBeGreaterThan(50);
    expect(foreign).toEqual([]);
  });

  it('draws the letters of a connector without a local mark', () => {
    const slack = CONNECTORS.find((connector) => connector.id === 'slack');
    const { container } = render(<OfficialConnectorLogo connector={slack!} />);
    expect(container.querySelector('svg text')?.textContent).toBe(slack!.iconText);
  });

  it('keeps the local mark of a connector that has one', () => {
    const openai = CONNECTORS.find((connector) => connector.id === 'openai');
    const { container } = render(<OfficialConnectorLogo connector={openai!} />);
    expect(container.querySelector('svg path')).not.toBeNull();
    expect(container.querySelector('svg text')).toBeNull();
  });
});
