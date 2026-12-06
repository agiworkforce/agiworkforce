import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

jest.mock('lucide-react-native', () => new Proxy({}, { get: () => () => null }));

import { SettingsInfo } from '../src/features/settings/Common';

describe('SettingsInfo heading', () => {
  // mobile/VQ-9: on the iPhone SE "Session management and account security" ran past its
  // card because the heading sat in a row with its icon and could not shrink.
  it('shrinks and wraps inside its card instead of running past it', () => {
    const screen = render(
      <SettingsInfo
        title="A heading that is far too long for one line on a narrow phone"
        body="Body"
      />,
    );
    const title = StyleSheet.flatten(
      screen.getByText('A heading that is far too long for one line on a narrow phone').props.style,
    );
    expect(title.flexShrink).toBe(1);
  });
});
