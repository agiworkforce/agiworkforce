import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StyleMenu, useActiveStyleName } from './StyleMenu';
import { useStyleStore, getStyleInstruction } from '@features/chat/stores/style-store';

vi.mock('@/app/settings/_lib/preferences-client', () => ({
  fetchStoredPreferenceNamespace: vi.fn().mockResolvedValue({}),
  invalidatePreferencesSnapshot: vi.fn(),
  savePreferenceNamespace: vi.fn().mockResolvedValue(undefined),
}));

function OpenStyleMenu() {
  const [open, setOpen] = React.useState(true);
  const ref = React.useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} type="button">
        anchor
      </button>
      <StyleMenu open={open} anchorRef={ref} onClose={() => setOpen(false)} />
    </>
  );
}

describe('a custom style can be edited, not only made and deleted', () => {
  beforeEach(() => {
    act(() => {
      useStyleStore.setState({
        style: 'default',
        length: 'brief',
        activeCustomStyleId: null,
        customStyles: [],
      });
    });
  });

  it('opens the form on the style it was asked to edit', async () => {
    let id = '';
    act(() => {
      id = useStyleStore.getState().addCustomStyle('Shipping forecast', 'Be terse.', 'Rain later.');
    });
    const user = userEvent.setup();
    render(<OpenStyleMenu />);

    await user.click(screen.getByRole('button', { name: 'Edit Shipping forecast' }));

    expect(screen.getByText('Edit Custom Style')).toBeVisible();
    expect(screen.getByLabelText('Name')).toHaveValue('Shipping forecast');
    expect(screen.getByLabelText('Writing sample')).toHaveValue('Rain later.');
    expect(screen.getByLabelText('Style instruction')).toHaveValue('Be terse.');
    expect(useStyleStore.getState().customStyles[0]?.id).toBe(id);
  });

  it('is filled in with the keyboard alone, and keeps its words when Tab is pressed', async () => {
    const user = userEvent.setup();
    render(<OpenStyleMenu />);
    act(() => screen.getByRole('button', { name: 'Create Custom Style' }).focus());

    await user.keyboard('{Enter}');
    expect(screen.getByLabelText('Name')).toHaveFocus();
    await user.keyboard('Kai{Home}{Tab}');
    expect(screen.getByLabelText('Name')).toHaveValue('Kai');
    expect(screen.getByLabelText('Writing sample')).toHaveFocus();
    await user.keyboard('Short words.{ArrowUp}{Tab}Be terse.{Tab}');
    expect(screen.getByRole('button', { name: 'Save' })).toHaveFocus();
    await user.tab();
    await user.tab();
    expect(screen.getByLabelText('Name')).toHaveFocus();
    await user.tab({ shift: true });
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.tab({ shift: true });
    await user.keyboard('{Enter}');

    expect(useStyleStore.getState().customStyles).toMatchObject([
      { name: 'Kai', instruction: 'Be terse.', sampleText: 'Short words.' },
    ]);
  });

  it('puts the cursor back on Create Custom Style when the form is cancelled', async () => {
    const user = userEvent.setup();
    render(<OpenStyleMenu />);
    await user.click(screen.getByRole('button', { name: 'Create Custom Style' }));

    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.getByRole('button', { name: 'Create Custom Style' })).toHaveFocus();
  });

  it('writes the edit back through updateCustomStyle without making a second style', async () => {
    act(() => {
      useStyleStore.getState().addCustomStyle('Shipping forecast', 'Be terse.', 'Rain later.');
    });
    const user = userEvent.setup();
    render(<OpenStyleMenu />);

    await user.click(screen.getByRole('button', { name: 'Edit Shipping forecast' }));

    const instruction = screen.getByLabelText('Style instruction');
    await user.clear(instruction);
    await user.type(instruction, 'Write like a weather bulletin.');
    await user.click(screen.getByRole('button', { name: /Save changes/ }));

    await waitFor(() => {
      const styles = useStyleStore.getState().customStyles;
      expect(styles).toHaveLength(1);
      expect(styles[0]?.instruction).toBe('Write like a weather bulletin.');
      expect(styles[0]?.sampleText).toBe('Rain later.');
    });
  });

  it('leaves the stored style alone when the edit is cancelled', async () => {
    act(() => {
      useStyleStore.getState().addCustomStyle('Shipping forecast', 'Be terse.', 'Rain later.');
    });
    const user = userEvent.setup();
    render(<OpenStyleMenu />);

    await user.click(screen.getByRole('button', { name: 'Edit Shipping forecast' }));

    const instruction = screen.getByLabelText('Style instruction');
    await user.clear(instruction);
    await user.type(instruction, 'Something else entirely.');
    await user.click(screen.getByRole('button', { name: /Cancel/ }));

    expect(useStyleStore.getState().customStyles[0]?.instruction).toBe('Be terse.');
    expect(screen.queryByText('Edit Custom Style')).toBeNull();
  });

  it('still creates a new style when the form was not opened from a style', async () => {
    const user = userEvent.setup();
    render(<OpenStyleMenu />);

    await user.click(screen.getByRole('button', { name: /Create Custom Style/ }));

    await user.type(screen.getByLabelText('Name'), 'Plain');
    await user.type(screen.getByLabelText('Style instruction'), 'Say it once, in plain words.');
    await user.click(screen.getByRole('button', { name: /^Save$/ }));

    await waitFor(() => {
      const styles = useStyleStore.getState().customStyles;
      expect(styles).toHaveLength(1);
      expect(styles[0]?.name).toBe('Plain');
    });
  });

  it('steps aside while its delete question is open, and comes back after it', async () => {
    act(() => {
      useStyleStore.getState().addCustomStyle('Sailor', 'Talk like a sailor.', '');
    });
    const user = userEvent.setup();
    render(<OpenStyleMenu />);

    await user.click(screen.getByRole('button', { name: 'Delete Sailor' }));
    expect(await screen.findByRole('alertdialog', { name: 'Delete "Sailor"?' })).toBeVisible();
    expect(document.querySelector('[aria-label="Response style"]')).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', { name: 'Delete Sailor' })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Delete Sailor' }));
    await user.click(await screen.findByRole('button', { name: 'Delete style' }));
    await waitFor(() => expect(useStyleStore.getState().customStyles).toHaveLength(0));
    expect(await screen.findByRole('dialog', { name: 'Response style' })).toBeVisible();
  });

  it('labels every field in both the create and the edit form', async () => {
    act(() => {
      useStyleStore.getState().addCustomStyle('Shipping forecast', 'Be terse.', 'Rain later.');
    });
    const user = userEvent.setup();
    render(<OpenStyleMenu />);

    await user.click(screen.getByRole('button', { name: /Create Custom Style/ }));
    for (const field of ['Name', 'Writing sample', 'Style instruction']) {
      expect(screen.getByLabelText(field)).toBeVisible();
    }

    await user.click(screen.getByRole('button', { name: /Cancel/ }));
    await user.click(screen.getByRole('button', { name: 'Edit Shipping forecast' }));
    for (const field of ['Name', 'Writing sample', 'Style instruction']) {
      expect(screen.getByLabelText(field)).toBeVisible();
    }
  });
});

describe('the Learning response style', () => {
  beforeEach(() => {
    act(() => {
      useStyleStore.setState({
        style: 'default',
        length: 'standard',
        activeCustomStyleId: null,
        customStyles: [],
      });
    });
  });

  it('is listed and selects the learning style', async () => {
    const user = userEvent.setup();
    render(<OpenStyleMenu />);

    await user.click(await screen.findByRole('button', { name: /Learning/ }));

    expect(useStyleStore.getState().style).toBe('learning');
  });

  it('sends a teaching instruction with check-in questions for new requests', () => {
    const instruction = getStyleInstruction('learning');

    expect(instruction).toContain('Teach step by step');
    expect(instruction).toContain('question');
  });
});

describe('StyleMenu, opened from the + menu', () => {
  beforeEach(() => {
    act(() => {
      useStyleStore.setState({
        style: 'default',
        length: 'brief',
        activeCustomStyleId: null,
        customStyles: [],
      });
    });
  });

  function Anchor({ open, onClose }: { open: boolean; onClose: () => void }) {
    const ref = React.useRef<HTMLButtonElement>(null);
    return (
      <>
        <button ref={ref} type="button">
          anchor
        </button>
        <StyleMenu open={open} anchorRef={ref} onClose={onClose} />
      </>
    );
  }

  it('lists the presets and the custom styles', async () => {
    act(() => {
      useStyleStore.getState().addCustomStyle('Pirate', 'Write like a pirate', '');
    });
    render(<Anchor open onClose={vi.fn()} />);

    const panel = await screen.findByRole('dialog', { name: 'Response style' });
    expect(within(panel).getAllByRole('button', { name: /^Concise/ }).length).toBeGreaterThan(0);
    expect(within(panel).getByText('Pirate')).toBeInTheDocument();
  });

  it('applies the chosen preset and closes', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<Anchor open onClose={onClose} />);

    const panel = await screen.findByRole('dialog', { name: 'Response style' });
    await user.click(within(panel).getAllByRole('button', { name: /^Concise/ })[0]!);

    expect(useStyleStore.getState().style).toBe('concise');
    expect(onClose).toHaveBeenCalled();
  });

  it('closes on a press outside the panel and stays open for one inside it', async () => {
    const onClose = vi.fn();
    render(<Anchor open onClose={onClose} />);
    const panel = await screen.findByRole('dialog', { name: 'Response style' });

    fireEvent.mouseDown(panel);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.mouseDown(document.body);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders nothing while closed and listens for nothing', () => {
    const onClose = vi.fn();
    render(<Anchor open={false} onClose={onClose} />);

    expect(screen.queryByRole('dialog', { name: 'Response style' })).toBeNull();
    fireEvent.mouseDown(document.body);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('useActiveStyleName', () => {
  function Name() {
    const name = useActiveStyleName();
    return <p data-testid="name">{name ?? 'none'}</p>;
  }

  it('is null on the saved default and names a preset or a custom style otherwise', () => {
    act(() => {
      useStyleStore.setState({
        style: 'default',
        length: 'brief',
        activeCustomStyleId: null,
        customStyles: [],
      });
    });
    render(<Name />);
    expect(screen.getByTestId('name')).toHaveTextContent('none');

    act(() => useStyleStore.getState().setStyle('formal'));
    expect(screen.getByTestId('name')).toHaveTextContent('Formal');

    act(() => {
      useStyleStore.getState().addCustomStyle('Pirate', 'Write like a pirate', '');
    });
    const custom = useStyleStore.getState().customStyles[0]!;
    act(() => useStyleStore.getState().setActiveCustomStyle(custom.id));
    expect(screen.getByTestId('name')).toHaveTextContent('Pirate');
  });
});
