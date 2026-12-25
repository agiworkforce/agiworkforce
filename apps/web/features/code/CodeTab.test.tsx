import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgiCodePresence } from '@/features/desktop-host';
import { useOpenAgiCode } from './agi-code-tab';

type DesktopHostModule = typeof import('@/features/desktop-host');

const app = vi.hoisted(() => ({ presence: 'absent', inApp: true }));
const navigation = vi.hoisted(() => ({ search: '', push: vi.fn() }));

vi.mock('@/features/desktop-host', async (importOriginal) => ({
  ...(await importOriginal<DesktopHostModule>()),
  useAgiCodePresence: () => app.presence,
  useDesktopHost: () => (app.inApp ? {} : null),
}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: navigation.push }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
vi.mock('./components/AgiCodeSurface', () => ({ AgiCodeSurface: () => <p>AGI Code view</p> }));
vi.mock('./CloudCodePage', () => ({
  CloudCodePage: function Hosted({ sessionId }: { sessionId?: string }) {
    const openAgiCode = useOpenAgiCode();
    return (
      <>
        <p>Hosted screens {sessionId}</p>
        {openAgiCode && <button onClick={openAgiCode}>Back</button>}
      </>
    );
  },
}));

const { CodeTab } = await import('./CodeTab');

const hosted = () => screen.queryByText(/Hosted screens/) !== null;
const agiCode = () => screen.queryByText('AGI Code view') !== null;

function at(presence: AgiCodePresence, search = '', inApp = true) {
  Object.assign(app, { presence, inApp });
  navigation.search = search;
}

beforeEach(() => {
  navigation.push.mockClear();
});

describe('the Code tab', () => {
  it.each([
    ['a browser', 'absent', false],
    ['an app without AGI Code', 'absent', true],
    ['an app where it is turned off', 'off', true],
  ] as const)('keeps the hosted screens in %s', (_name, presence, inApp) => {
    at(presence, '', inApp);
    render(<CodeTab />);
    expect(hosted()).toBe(true);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('shows the hosted screens to a browser before anything has answered', () => {
    at('reading', '', false);
    render(<CodeTab />);
    expect(hosted()).toBe(true);
  });

  it('waits for the app to answer instead of flashing the hosted screens', () => {
    at('reading');
    const { rerender } = render(<CodeTab />);
    expect(hosted()).toBe(false);
    at('on');
    rerender(<CodeTab />);
    expect(agiCode()).toBe(true);
  });

  it.each(['earlier=1', 'missing=1', 'github=connected', 'local=root-1&thread=thread-1'])(
    'keeps the hosted screens readable at ?%s',
    (search) => {
      at('on', search);
      render(<CodeTab />);
      expect(hosted()).toBe(true);
    },
  );

  it('opens a hosted session by its address, with a way back', () => {
    at('on');
    render(<CodeTab sessionId="session-1" />);
    expect(screen.getByText('Hosted screens session-1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Back' })).toBeInTheDocument();
  });

  it('stays on the earlier sessions when they tidy the address, until the person goes back', async () => {
    at('on', 'earlier=1');
    const { rerender } = render(<CodeTab />);
    navigation.search = '';
    rerender(<CodeTab />);
    expect(hosted()).toBe(true);

    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(navigation.push).toHaveBeenCalledWith('/code');
    expect(agiCode()).toBe(true);

    navigation.search = 'earlier=1';
    act(() => rerender(<CodeTab />));
    expect(hosted()).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(agiCode()).toBe(true);
  });
});
