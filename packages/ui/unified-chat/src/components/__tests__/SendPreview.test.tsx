import { describe, expect, it } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import {
  PRIVACY_MODE_DISPLAY,
  summarizeSendPreview,
  type SendPreviewPresentation,
} from '@agiworkforce/types';
import { SendPreview } from '../SendPreview';

const LOCAL_MODEL_LABEL = 'Local Model Fixture';
const DIRECT_MODEL_LABEL = 'Direct Model Fixture';

function localPresentation(): SendPreviewPresentation {
  return summarizeSendPreview({
    providerMode: 'Local',
    modelLabel: LOCAL_MODEL_LABEL,
    messageBody: 'hi',
    attachmentSummaries: [{ name: 'a.png', mimeType: 'image/png' }],
  });
}

describe('SendPreview', () => {
  it('renders a privacy-positive banner for Local turns, one line until expanded', () => {
    render(<SendPreview presentation={localPresentation()} />);
    expect(screen.getByText('Stays on this device')).toBeDefined();
    expect(screen.getByText('Local')).toBeDefined();
    expect(screen.queryByText(/nothing is uploaded/i)).toBeNull();

    fireEvent.click(screen.getByText(/Show details/i));
    expect(screen.getByText(/nothing is uploaded/i)).toBeDefined();
  });

  it('renders the BYOK destination host call-out behind the disclosure', () => {
    const presentation = summarizeSendPreview({
      providerMode: 'DirectByok',
      destinationHost: 'api.anthropic.com',
      modelLabel: DIRECT_MODEL_LABEL,
    });
    render(<SendPreview presentation={presentation} />);
    expect(screen.getByText('Sent to api.anthropic.com')).toBeDefined();
    expect(screen.getByText('Your key')).toBeDefined();
    expect(screen.queryByText(/your API key/i)).toBeNull();

    fireEvent.click(screen.getByText(/Show details/i));
    expect(screen.getByText(/your API key/i)).toBeDefined();
  });

  it('renders the Cloud gateway call-out for ManagedNative behind the disclosure', () => {
    const presentation = summarizeSendPreview({
      providerMode: 'ManagedNative',
    });
    render(<SendPreview presentation={presentation} />);
    expect(screen.getByText('Sent through Cloud gateway')).toBeDefined();
    expect(screen.getByText(PRIVACY_MODE_DISPLAY.managed.shortLabel)).toBeDefined();
    expect(screen.queryByText(/Cloud retention and access controls/i)).toBeNull();

    fireEvent.click(screen.getByText(/Show details/i));
    expect(screen.getByText(/Cloud retention and access controls/i)).toBeDefined();
  });

  it('exposes provider-mode + stays-local data attributes for host wiring', () => {
    render(<SendPreview presentation={localPresentation()} />);
    const root = screen.getByTestId('send-preview');
    expect(root.getAttribute('data-provider-mode')).toBe('Local');
    expect(root.getAttribute('data-stays-local')).toBe('true');
  });

  it('shows the model label in the header strip', () => {
    render(<SendPreview presentation={localPresentation()} />);
    expect(screen.getByText(LOCAL_MODEL_LABEL)).toBeDefined();
  });

  it('hides the details block by default and reveals it when expanded', () => {
    render(<SendPreview presentation={localPresentation()} />);
    expect(screen.queryByTestId('send-preview-details')).toBeNull();
    fireEvent.click(screen.getByText(/Show details/i));
    expect(screen.getByTestId('send-preview-details')).toBeDefined();
    expect(screen.getByText('Message')).toBeDefined();
    expect(screen.getByText('2 chars')).toBeDefined();
    expect(screen.getByText('Attachments')).toBeDefined();
    expect(screen.getByText('1 attachment (png)')).toBeDefined();
  });

  it('respects defaultExpanded for hosts that want a permanently-open preview', () => {
    render(<SendPreview presentation={localPresentation()} defaultExpanded />);
    expect(screen.getByTestId('send-preview-details')).toBeDefined();
    fireEvent.click(screen.getByText(/Hide details/i));
    expect(screen.queryByTestId('send-preview-details')).toBeNull();
  });

  it('keeps the disclosure for the banner text but omits the details grid when there is nothing extra', () => {
    const presentation = summarizeSendPreview({
      providerMode: 'Local',
      // No body, attachments, system prompt, context, tools, source-session.
    });
    render(<SendPreview presentation={presentation} />);
    expect(screen.queryByTestId('send-preview-details')).toBeNull();

    fireEvent.click(screen.getByText(/Show details/i));
    const details = screen.getByTestId('send-preview-details');
    expect(details).toBeDefined();
    expect(screen.getByText(presentation.bannerCopy)).toBeDefined();
    expect(details.querySelector('dl')).toBeNull();
  });

  it('says in words where a message goes, in the same plain box for every provider', () => {
    const { rerender } = render(<SendPreview presentation={localPresentation()} />);
    const modes = ['DirectByok', 'ManagedGateway'] as const;
    const box = screen.getByTestId('send-preview').className;
    const destinations = [localPresentation().destinationLabel];
    expect(screen.getByText(localPresentation().destinationLabel)).toBeDefined();
    expect(box.split(' ')).toEqual(expect.arrayContaining(['border-border', 'bg-card']));

    for (const providerMode of modes) {
      const presentation = summarizeSendPreview({ providerMode });
      rerender(<SendPreview presentation={presentation} />);
      expect(screen.getByText(presentation.destinationLabel)).toBeDefined();
      expect(screen.getByTestId('send-preview').className).toBe(box);
      destinations.push(presentation.destinationLabel);
    }
    expect(new Set(destinations).size).toBe(3);
  });

  it('surfaces the source-session label in details when supplied', () => {
    const presentation = summarizeSendPreview({
      providerMode: 'Local',
      sourceSessionLabel: 'Session conv-7',
    });
    render(<SendPreview presentation={presentation} defaultExpanded />);
    expect(screen.getByText('Source session')).toBeDefined();
    expect(screen.getByText('Session conv-7')).toBeDefined();
  });

  it('renders an unobtrusive compact destination control with details on demand', () => {
    const presentation = summarizeSendPreview({
      providerMode: 'ManagedGateway',
      destinationHost: 'AGI managed cloud',
      modelLabel: 'Auto',
      toolNames: ['Web search'],
    });
    render(<SendPreview presentation={presentation} variant="compact" />);

    expect(screen.getByText(PRIVACY_MODE_DISPLAY.managed.label)).toBeDefined();
    expect(screen.queryByText(presentation.bannerCopy)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /show send details/i }));

    expect(screen.getByText(presentation.bannerCopy)).toBeDefined();
    expect(screen.getByText('Web search')).toBeDefined();
  });
});
