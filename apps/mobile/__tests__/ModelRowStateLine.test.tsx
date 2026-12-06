import React from 'react';
import { render } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { ModelRow } from '@/src/features/model-picker/components/ModelRow';
import { ModelFilterChips } from '@/src/features/model-picker/components/ModelFilterChips';
import type { ModelDef } from '@/src/features/model-picker/service';

jest.mock('@/services/modelDownload', () => ({
  downloadModel: jest.fn(),
  excludeModelFilesFromBackup: jest.fn().mockResolvedValue(undefined),
  cancelDownload: jest.fn(),
  assertDownloadAllowed: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('lucide-react-native', () => {
  const icon = jest.fn().mockReturnValue(null);
  return new Proxy({}, { get: () => icon });
});

const MODEL: ModelDef = {
  id: 'local-fixture',
  name: 'Apple Intelligence Fixture',
  provider: 'local',
  providerLabel: 'On device',
  contextWindow: 4096,
  maxOutput: 1024,
  supportsVision: false,
  supportsThinking: false,
  tier: 'standard',
  surface: 'local',
  availability: 'download_required',
  runtimeLabel: 'llama.rn',
  detailLabel: 'llama.rn',
  fileSizeBytes: 2_500_000_000,
  license: 'Apache-2.0',
};

function renderRow(status: string, overrides: Partial<ModelDef> = {}) {
  return render(
    <ModelRow
      model={{ ...MODEL, ...overrides }}
      isSelected={false}
      isFavorite={false}
      isExpanded={false}
      thinkingEnabled={false}
      installStatus={{ status, progress: 0 } as never}
      onSelect={jest.fn()}
      onLockedPress={jest.fn()}
      onToggleFavorite={jest.fn()}
      onToggleThinking={jest.fn()}
    />,
  );
}

// mobile/VQ-5: on an iPhone SE the name shared a line with its size and an uppercase READY or
// DOWNLOAD pill, and was cut to "Buil…" and "2.5…".
describe('a model row states its size and state on a second line, in plain text', () => {
  it('keeps the name on a line of its own', () => {
    const screen = renderRow('download_required');
    const name = screen.getByText('Apple Intelligence Fixture');
    expect(name.props.numberOfLines).toBe(1);
    expect(screen.getByTestId('model-row-origin').props.children).toMatch(/GB · Download$/);
  });

  it('draws no pill for Download and none for Ready', () => {
    const download = renderRow('download_required');
    expect(download.queryByText('Download')).toBeNull();
    download.unmount();

    const ready = renderRow('ready');
    expect(ready.queryByText('Ready')).toBeNull();
    expect(ready.getByLabelText(/, ready$/)).toBeTruthy();
    expect(ready.getByTestId('model-row-origin').props.children).not.toMatch(/Download/);
  });

  it('says a download needs retrying in the same line', () => {
    const screen = renderRow('failed');
    expect(screen.getByTestId('model-row-origin').props.children).toMatch(/Retry$/);
  });
});

describe('the filter chips', () => {
  it('stay on one scrolling row at any width', () => {
    const screen = render(<ModelFilterChips active={[]} onToggle={jest.fn()} />);
    const row = screen.getByTestId('model-filters');
    expect(row.props.horizontal).toBe(true);
    const content = StyleSheet.flatten(row.props.contentContainerStyle);
    expect(content.flexWrap).toBeUndefined();
  });
});
