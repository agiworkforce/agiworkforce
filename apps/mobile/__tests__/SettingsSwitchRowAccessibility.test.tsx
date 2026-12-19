import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { Globe } from 'lucide-react-native';
import { SettingsSwitchRow } from '@/src/features/settings/Common';

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: () => icon });
});

const LABEL = 'Reduce sensitive content';

function renderRow(value: boolean, onValueChange = jest.fn()) {
  render(
    <SettingsSwitchRow
      label={LABEL}
      description="Hides answers that may be upsetting"
      icon={Globe}
      value={value}
      onValueChange={onValueChange}
    />,
  );
  return onValueChange;
}

describe('the settings switch row announces its state once', () => {
  it.each([true, false])('names the switch by its label alone when value is %s', (value) => {
    renderRow(value);

    const toggle = screen.getByRole('switch', { name: LABEL, checked: value });
    expect(toggle.props.accessibilityLabel).toBe(LABEL);
    expect(screen.getAllByLabelText(LABEL, { exact: false })).toHaveLength(1);
    expect(screen.queryByLabelText(/\. (On|Off)$/)).toBeNull();
  });

  it('toggles through the switch', () => {
    const onValueChange = renderRow(false);

    fireEvent(screen.getByRole('switch', { name: LABEL }), 'valueChange', true);

    expect(onValueChange).toHaveBeenCalledWith(true);
  });
});
