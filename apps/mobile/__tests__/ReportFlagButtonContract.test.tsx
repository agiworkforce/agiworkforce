/* eslint-disable @typescript-eslint/no-require-imports */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

jest.mock('@agiworkforce/cloud-contracts', () => {
  const actual = jest.requireActual('@agiworkforce/cloud-contracts');
  return {
    ...actual,
    CONTENT_REPORT_CATEGORIES: [...actual.CONTENT_REPORT_CATEGORIES].reverse(),
  };
});

jest.mock('@/src/ui/theme', () => {
  const actual = jest.requireActual('@/src/ui/theme/tokens');
  return { ...actual, useThemeColors: () => actual.lightColors };
});

jest.mock('@/components/ui/Text', () => {
  const RN = require('react-native');
  const Text = (props: Record<string, unknown>) => <RN.Text {...props} />;
  Text.displayName = 'Text';
  return { Text };
});

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  return {
    Flag: (props: Record<string, unknown>) => <RN.View {...props} />,
    X: (props: Record<string, unknown>) => <RN.View {...props} />,
  };
});

jest.mock('@/services/contentReport', () => ({
  saveContentReport: jest.fn(),
  openSupportEmail: jest.fn(),
  sendStoredContentReport: jest.fn(),
  resumeQueuedContentReports: jest.fn(),
}));

import {
  CONTENT_REPORT_CATEGORIES,
  CONTENT_REPORT_NOTE_MAX_CHARS,
} from '@agiworkforce/cloud-contracts';
import { ReportFlagButton } from '@/src/features/chat/components/ReportFlagButton';

describe('ReportFlagButton and the content report contract', () => {
  const openSheet = () => {
    const view = render(
      <ReportFlagButton messageId="msg-1" conversationId="conv-1" contentExcerpt="Answer text" />,
    );
    fireEvent.press(view.getByLabelText('Report this response'));
    return view;
  };

  it('lists the categories the shared contract defines, in its order', () => {
    const { getAllByTestId } = openSheet();
    const shown = getAllByTestId(/^report-category-/).map((node) =>
      String(node.props.testID).replace('report-category-', ''),
    );
    expect(shown).toEqual([...CONTENT_REPORT_CATEGORIES]);
  });

  it('lets the note run to the limit the intake route accepts', () => {
    const { getByTestId } = openSheet();
    expect(getByTestId('report-note-input').props.maxLength).toBe(CONTENT_REPORT_NOTE_MAX_CHARS);
  });
});
