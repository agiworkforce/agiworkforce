/* eslint-disable @typescript-eslint/no-require-imports */

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

jest.mock('lucide-react-native', () => {
  const RN = require('react-native');
  return new Proxy(
    {},
    {
      get: (_target, name) =>
        name === '__esModule' ? true : (props: Record<string, unknown>) => <RN.View {...props} />,
    },
  );
});

import React from 'react';
import { Dimensions, KeyboardAvoidingView } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ProjectEditorModal } from '../components/ProjectEditorModal';
import type { ProjectEditor } from '../useProjectEditor';

function editorStub(): ProjectEditor {
  return {
    visible: true,
    editingProject: null,
    isCloud: true,
    formName: '',
    setFormName: jest.fn(),
    formDescription: '',
    setFormDescription: jest.fn(),
    formInstructions: '',
    setFormInstructions: jest.fn(),
    selectedTemplateId: '',
    setSelectedTemplateId: jest.fn(),
    memoryScope: 'default',
    setMemoryScope: jest.fn(),
    openCreate: jest.fn(),
    openEdit: jest.fn(),
    close: jest.fn(),
    requestClose: jest.fn(),
    save: jest.fn(),
    isScopeCurrent: jest.fn(() => true),
    currentScope: jest.fn(() => null),
  };
}

describe('the project editor above the keyboard', () => {
  it("pads by the page sheet's gap from the top of the screen, so Create stays above the keyboard", () => {
    render(<ProjectEditorModal editor={editorStub()} />);
    const windowHeight = Dimensions.get('window').height;
    const sheetHeight = windowHeight - 62;

    expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.keyboardVerticalOffset).toBe(0);

    fireEvent(screen.getByTestId('project-editor-sheet'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 402, height: sheetHeight } },
    });

    expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.keyboardVerticalOffset).toBe(62);
  });
});
