/* eslint-disable @typescript-eslint/no-require-imports */

import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { summarizeSendPreview } from '@agiworkforce/types';

jest.mock('@/src/ui/theme', () => {
  const actual = jest.requireActual('@/src/ui/theme/tokens');
  return {
    ...actual,
    useThemeColors: () => actual.colors,
  };
});

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  const factory = (name: string) => (props: Record<string, unknown>) => (
    <RN.View testID={`icon-${name}`} {...props} />
  );
  return {
    ChevronDown: factory('chevron-down'),
    ChevronUp: factory('chevron-up'),
    Cloud: factory('cloud'),
    HardDrive: factory('hard-drive'),
    Lock: factory('lock'),
  };
});

import { SendPreview, sendDetailsSentence } from '@/src/features/chat/components/SendPreview';
import { HEADER_TEXT_SCALE_LIMIT } from '@/src/ui/theme/tokens';

const LOCAL_MODEL_LABEL = 'Fixture Local Model';
const CLOUD_MODEL_LABEL = 'Fixture Cloud Model';

function localPresentation() {
  return summarizeSendPreview({
    providerMode: 'Local',
    modelLabel: LOCAL_MODEL_LABEL,
    modelId: 'fixture-local-model',
    messageBody: 'hi',
  });
}

function cloudPresentation(extra: Parameters<typeof summarizeSendPreview>[0] | object = {}) {
  return summarizeSendPreview({
    providerMode: 'ManagedGateway',
    destinationHost: 'agiworkforce.example',
    modelLabel: CLOUD_MODEL_LABEL,
    modelId: 'fixture-cloud-model',
    ...extra,
  });
}

describe('Mobile SendPreview', () => {
  it('caps the label at the header text scale so the action row stays on screen', () => {
    const { getByText } = render(<SendPreview presentation={localPresentation()} />);
    expect(getByText('Stays on device').props.maxFontSizeMultiplier).toBe(HEADER_TEXT_SCALE_LIMIT);
  });

  it('shows one trust label and nothing else until opened', () => {
    const { getByText, queryByTestId } = render(<SendPreview presentation={cloudPresentation()} />);
    expect(getByText('Sent to AGI Cloud')).toBeTruthy();
    expect(queryByTestId('icon-cloud')).toBeTruthy();
    expect(queryByTestId('send-preview-panel')).toBeNull();
  });

  it('maps the legacy direct-provider route to Cloud sign-in', () => {
    const presentation = summarizeSendPreview({
      providerMode: 'DirectByok',
      destinationHost: 'api.anthropic.com',
    });
    const { getByText, queryByText, getByTestId } = render(
      <SendPreview presentation={presentation} defaultExpanded />,
    );
    expect(getByText('Sign in for AGI Cloud')).toBeTruthy();
    expect(getByTestId('send-preview-panel').props.children).toMatch(
      /Sign in to use AGI Cloud\. Local Mode works without an account\./,
    );
    expect(queryByText(/byok/i)).toBeNull();
  });

  // mobile/VQ-4: a bordered card with a lock, an uppercase LOCAL or CLOUD pill and three
  // lines of engineering copy sat above the composer. It is one sentence now.
  it('opens as one plain sentence with no card, lock, pill or payload size', () => {
    const { getByTestId, queryByTestId, queryByText } = render(
      <SendPreview presentation={cloudPresentation({ messageBody: 'x'.repeat(53) })} />,
    );
    fireEvent.press(getByTestId('send-preview-toggle'));
    const panel = getByTestId('send-preview-panel');
    expect(panel.props.children).toBe(`Sent to AGI Cloud and answered by ${CLOUD_MODEL_LABEL}.`);
    expect(queryByTestId('icon-lock')).toBeNull();
    expect(queryByText('CLOUD')).toBeNull();
    expect(queryByText('Cloud')).toBeNull();
    expect(queryByText(/chars/)).toBeNull();
    expect(queryByText(/retention|system prompt/i)).toBeNull();
    const style = Object.assign({}, ...[panel.props.style].flat(3).filter(Boolean));
    expect(style.borderWidth).toBeUndefined();
    expect(style.backgroundColor).toBeUndefined();
    fireEvent.press(getByTestId('send-preview-toggle'));
    expect(queryByTestId('send-preview-panel')).toBeNull();
  });

  describe('sendDetailsSentence', () => {
    it('says Local stays on the device and names the model', () => {
      expect(sendDetailsSentence(localPresentation())).toBe(
        `Stays on this device and answered by ${LOCAL_MODEL_LABEL}.`,
      );
    });

    it('names no model for Auto or when none was chosen', () => {
      expect(sendDetailsSentence(cloudPresentation({ modelId: 'auto' }))).toBe(
        'Sent to AGI Cloud.',
      );
      expect(sendDetailsSentence(summarizeSendPreview({ providerMode: 'ManagedGateway' }))).toBe(
        'Sent to AGI Cloud.',
      );
    });

    it('keeps the attachment count because files leave the device', () => {
      expect(
        sendDetailsSentence(
          cloudPresentation({
            attachmentCount: 2,
            attachmentSummaries: [{ mimeType: 'application/pdf' }, { mimeType: 'image/png' }],
          }),
        ),
      ).toBe(
        `Sent to AGI Cloud and answered by ${CLOUD_MODEL_LABEL}. 2 attachments (pdf, png) included.`,
      );
    });
  });
});
