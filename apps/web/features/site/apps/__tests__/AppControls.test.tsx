import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PRODUCT_NAMES } from '@agiworkforce/types';
import { SURFACE_IDS, type SurfaceId } from '@/lib/surface-status';
import { BrowserTabs, type BrowserTab } from '../web/BrowserTabs';
import { MacDesk } from '../desktop/MacDesk';
import { chordOf } from '../desktop/chords';
import { PhoneTour, type PhoneStory } from '../mobile/PhoneTour';
import { ChromeWindow } from '../chrome/ChromeWindow';
import { ShotShelf, type Shot } from '../chrome/ShotShelf';
import { AppBoard, type BoardRow } from '../download/AppBoard';
import { FirstMessage } from '../start/FirstMessage';
import { Globe } from 'lucide-react';

beforeEach(() => {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  );
});

describe('the browser on /web', () => {
  const TABS: readonly BrowserTab[] = [
    { id: 'chat', label: 'Chat', address: 'example.test/chat', window: <p>The chat</p> },
    { id: 'memory', label: 'Memory', address: 'example.test/memory', window: <p>The facts</p> },
  ];

  it('opens the part a tab names, by pointer and by keyboard', () => {
    render(
      <BrowserTabs label="Parts" tabs={TABS} newTab={{ href: '/start', label: 'Open the chat' }} />,
    );
    const [chat, memory] = screen.getAllByRole('tab');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('The chat');

    fireEvent.click(memory!);
    expect(memory).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('The facts');
    expect(screen.getByText('example.test/memory')).toBeInTheDocument();

    fireEvent.keyDown(memory!, { key: 'ArrowLeft' });
    expect(chat).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('link', { name: 'Open the chat' })).toHaveAttribute('href', '/start');
  });
});

describe('the Mac on /desktop', () => {
  const desk = () =>
    render(
      <MacDesk
        windows={{ thread: <p>A thread</p>, 'new-chat': <p>An empty chat</p> }}
        greeting="Good afternoon"
        quickAsk={{ label: 'Quick Ask', keys: chordOf('quickAsk') }}
        shortcuts={[{ label: 'Dictation', keys: chordOf('voice') }]}
      />,
    );

  it('prints the shortcuts the app starts out with', () => {
    expect(chordOf('quickAsk')).toEqual(['⌥', '⇧', 'Space']);
  });

  it('opens Quick Ask from the menu bar and takes what is written to a chat', () => {
    desk();
    fireEvent.click(screen.getByRole('button', { name: `${PRODUCT_NAMES.desktop} menu` }));
    fireEvent.click(screen.getByRole('button', { name: /^Quick Ask/ }));

    const field = screen.getByRole('textbox', { name: 'Ask a question' });
    expect(field).toHaveFocus();
    expect(field).toHaveAttribute('name', 'starterPrompt');
    expect(field.closest('form')).toHaveAttribute('action', '/chat');

    fireEvent.keyDown(field, { key: 'Escape' });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('answers to the same keys as the app', () => {
    desk();
    fireEvent.keyDown(window, { code: 'Space', altKey: true, shiftKey: true });
    expect(screen.getByRole('textbox', { name: 'Ask a question' })).toBeInTheDocument();
    fireEvent.keyDown(window, { code: 'Space', altKey: true, shiftKey: true });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('starts a new chat in the window', () => {
    desk();
    fireEvent.click(screen.getByRole('button', { name: `${PRODUCT_NAMES.desktop} menu` }));
    fireEvent.click(screen.getByRole('button', { name: 'New Chat' }));
    expect(screen.getByText('An empty chat')).toBeInTheDocument();
  });
});

describe('the phone on /mobile', () => {
  const story = (screenName: PhoneStory['screen'], name: string): PhoneStory => ({
    screen: screenName,
    name,
    tagline: `${name} tagline`,
    body: `${name} body`,
    capabilities: [`${name} capability`],
    status: 'Planned',
  });
  const tour = () =>
    render(
      <PhoneTour
        words={<p>Words</p>}
        phoneLabel="The phone"
        title="Stories"
        lead="Lead"
        stories={[story('local', 'Chat'), story('asks', 'Data'), story('drawer', 'Workspace')]}
      />,
    );

  it('keeps every story in the page, open or not', () => {
    tour();
    for (const name of ['Chat', 'Data', 'Workspace']) {
      expect(screen.getByText(`${name} capability`)).toBeInTheDocument();
    }
  });

  it('switches between Local and Cloud', () => {
    tour();
    expect(screen.getByRole('radio', { name: 'Local' })).toBeChecked();
    fireEvent.click(screen.getByRole('radio', { name: 'Cloud' }));
    expect(screen.getByRole('radio', { name: 'Cloud' })).toBeChecked();
  });

  it('opens and closes the menu on the phone', () => {
    tour();
    fireEvent.click(screen.getByRole('button', { name: 'Open the menu on the phone' }));
    expect(screen.getByRole('figure', { name: 'The phone' })).toHaveTextContent('Recents');
    fireEvent.click(screen.getByRole('button', { name: 'Close the menu on the phone' }));
    expect(screen.getByRole('figure', { name: 'The phone' })).not.toHaveTextContent('Recents');
  });
});

describe('the Chrome window', () => {
  it('opens and closes the side panel from the toolbar', () => {
    render(<ChromeWindow label="Chrome" />);
    const toggle = screen.getByRole('button', { name: `${PRODUCT_NAMES.extension}, side panel` });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(toggle);
    expect(screen.queryByRole('group', { name: /side panel$/ })).not.toBeInTheDocument();
  });

  it('offers what the extension offers for an open page, and starts over on request', () => {
    render(<ChromeWindow label="Chrome" />);
    const panel = within(screen.getByRole('group', { name: /side panel$/ }));
    const actions = [
      ['Summarize Key points in a few lines', 'Summarize this page'],
      ['Find the facts Names, dates, numbers', 'Find the facts on this page'],
      ['Explain In simple words', 'Explain this page in simple words'],
      ['Translate Into another language', 'Translate this page'],
    ] as const;
    expect(panel.getByText('What do you need from this page?')).toBeInTheDocument();
    for (const [name, asks] of actions) {
      expect(panel.queryAllByRole('listitem')).toHaveLength(0);
      fireEvent.click(panel.getByRole('button', { name }));
      expect(panel.getByText(asks)).toBeInTheDocument();
      expect(panel.getAllByRole('listitem').length).toBeGreaterThan(2);
      fireEvent.click(panel.getByRole('button', { name: 'Start a new chat' }));
    }
    expect(panel.getByRole('button', { name: actions[0][0] })).toBeInTheDocument();
  });

  it('says in the picture what the extension itself says', () => {
    const catalog = JSON.parse(
      readFileSync(
        join(process.cwd(), '..', 'extension', '_locales', 'en', 'messages.json'),
        'utf8',
      ),
    ) as Record<string, { message: string }>;
    const says = (key: string): string => catalog[key]!.message;
    render(<ChromeWindow label="Chrome" />);
    const panel = within(screen.getByRole('group', { name: /side panel$/ }));
    for (const key of ['spStartTitle', 'spComposerPlaceholder', 'spAutonomyAskFirst'])
      expect(panel.getByText(says(key))).toBeInTheDocument();
    for (const action of ['Summarize', 'Extract', 'Explain', 'Translate']) {
      const name = `${says(`spStart${action}Title`)} ${says(`spStart${action}Hint`)}`;
      fireEvent.click(panel.getByRole('button', { name }));
      expect(panel.getByText(says(`spStart${action}`))).toBeInTheDocument();
      fireEvent.click(panel.getByRole('button', { name: 'Start a new chat' }));
    }
  });
});

describe('the shelf of extension screens', () => {
  const SHOTS: readonly Shot[] = ['Summaries', 'Tasks'].map((meta) => ({
    meta,
    title: `${meta} title`,
    body: `${meta} body`,
    image: { src: { src: `/${meta}.png`, width: 1280, height: 800 }, alt: `${meta} screen` },
  }));

  it('pairs each title and description with the real screenshot it describes', () => {
    render(<ShotShelf label="Screens" shots={SHOTS} />);
    const items = within(screen.getByRole('list', { name: 'Screens' })).getAllByRole('listitem');
    expect(items).toHaveLength(SHOTS.length);
    items.forEach((item, index) => {
      const shot = SHOTS[index]!;
      const inside = within(item);
      expect(inside.getByRole('heading', { level: 3, name: shot.title })).toBeInTheDocument();
      expect(item).toHaveTextContent(shot.body);
      const image = inside.getByRole('img', { name: shot.image.alt });
      expect(image).toHaveAttribute('width', '1280');
      expect(image).toHaveAttribute('height', '800');
    });
  });
});

describe('the board of apps on /download', () => {
  const ROWS: readonly BoardRow[] = SURFACE_IDS.map((surface) => ({
    surface,
    anchor: surface === 'cli' ? 'cli-downloads' : undefined,
    icon: Globe,
    name: `The ${surface} app`,
    platforms: 'Everywhere',
    status: 'Ready',
    about: { href: `/${surface}`, label: `More about ${surface}` },
    notice: surface === 'desktop' ? 'The check failed.' : undefined,
  }));
  const windows = Object.fromEntries(
    SURFACE_IDS.map((surface) => [surface, <p key={surface}>{`Window of ${surface}`}</p>]),
  ) as Record<SurfaceId, React.ReactNode>;
  const board = () =>
    render(
      <AppBoard
        id="board"
        title="Apps"
        lead="All of them"
        rows={ROWS}
        windows={windows}
        leading="web"
      />,
    );

  it('shows the window of the app that is open in the list', () => {
    board();
    expect(screen.getByText('Window of web')).toBeInTheDocument();
    const details = document.querySelector<HTMLDetailsElement>('[data-surface="mobile"] details')!;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    expect(screen.getByText('Window of mobile')).toBeInTheDocument();
  });

  it('opens the app a link to its anchor names', () => {
    window.location.hash = '#cli-downloads';
    board();
    expect(screen.getByText('Window of cli')).toBeInTheDocument();
    window.location.hash = '';
  });

  it('says what went wrong without the row being opened', () => {
    board();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('The check failed.');
    expect(alert.closest('details')).toBeNull();
  });
});

describe('the first message on /get-started', () => {
  it('carries what is written, or an example, to a chat', () => {
    render(
      <FirstMessage label="Write" send="Send" after="After" examples={['Compare two plans']} />,
    );
    const field = screen.getByRole('textbox', { name: 'Write' });
    fireEvent.click(screen.getByRole('button', { name: 'Compare two plans' }));
    expect(field).toHaveValue('Compare two plans');
    expect(field).toHaveAttribute('name', 'starterPrompt');
    expect(field.closest('form')).toHaveAttribute('action', '/chat');
  });
});
