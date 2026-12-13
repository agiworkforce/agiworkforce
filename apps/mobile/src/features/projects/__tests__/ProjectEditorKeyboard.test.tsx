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

jest.mock('@/src/features/projects/store', () => ({
  useProjectStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ updateProject: jest.fn() }),
}));

import React from 'react';
import { Dimensions, KeyboardAvoidingView, Modal, TextInput } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { ProjectEditorModal } from '../components/ProjectEditorModal';
import { ProjectInstructionsSheet } from '../components/ProjectInstructionsSheet';
import type { ProjectEditor } from '../useProjectEditor';

function editorStub(): ProjectEditor {
  return {
    scopeReady: true,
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

  it('focuses the name field only once the sheet is presented, not on mount', () => {
    render(<ProjectEditorModal editor={editorStub()} />);
    const name = screen.getByLabelText('Project name');
    expect(name.props.autoFocus).toBeFalsy();

    const focus = (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus;
    focus.mockClear();
    fireEvent(screen.UNSAFE_getByType(Modal), 'show');
    expect(focus).toHaveBeenCalledTimes(1);
  });
});

describe('the instructions sheet above the keyboard', () => {
  function renderSheet() {
    return render(
      <ProjectInstructionsSheet
        projectId="project-1"
        projectName="Kestrel Trip"
        instructions="Sign every answer."
        onClose={jest.fn()}
      />,
    );
  }

  it("pads by the page sheet's gap so the hint and any save error stay above the keyboard", () => {
    renderSheet();
    const windowHeight = Dimensions.get('window').height;

    fireEvent(screen.getByTestId('project-instructions-sheet'), 'layout', {
      nativeEvent: { layout: { x: 0, y: 0, width: 402, height: windowHeight - 62 } },
    });

    expect(screen.UNSAFE_getByType(KeyboardAvoidingView).props.keyboardVerticalOffset).toBe(62);
  });

  it('focuses the instructions only once the sheet is presented', () => {
    renderSheet();
    expect(screen.getByTestId('project-instructions-input').props.autoFocus).toBeFalsy();

    const focus = (TextInput as unknown as { prototype: { focus: jest.Mock } }).prototype.focus;
    focus.mockClear();
    fireEvent(screen.UNSAFE_getByType(Modal), 'show');
    expect(focus).toHaveBeenCalledTimes(1);
  });
});
