import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ConnectorLogo, hasConnectorLogo } from '../ConnectorLogo';

const WITHOUT_LOCAL_MARK = [
  'slack',
  'outlook',
  'onedrive',
  'teams',
  'sharepoint',
  'azure',
  'aws',
  'salesforce',
  'linkedin',
  'canva',
  'google-contacts',
  'bank-accounts',
  'cerner',
  'an-own-connector',
];

describe('ConnectorLogo', () => {
  it.each(WITHOUT_LOCAL_MARK)('draws letters for %s and asks nobody for a picture', (id) => {
    const { container } = render(<ConnectorLogo connectorId={id} fallbackText="XY" />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('XY');
    expect(hasConnectorLogo(id)).toBe(false);
  });

  it.each(['gmail', 'openai', 'google_drive'])('draws the local mark of %s', (id) => {
    const { container } = render(<ConnectorLogo connectorId={id} fallbackText="XY" />);
    expect(container.querySelector('svg path')).not.toBeNull();
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toBe('');
  });

  it.each(['notion', 'anthropic-api', 'circleci', 'basecamp', 'zendesk'])(
    'draws the near-black mark of %s in the ink of the page, so the dark theme shows it',
    (id) => {
      const { container } = render(<ConnectorLogo connectorId={id} />);
      expect(container.querySelector('svg')?.getAttribute('style')).toContain('currentcolor');
    },
  );
});
