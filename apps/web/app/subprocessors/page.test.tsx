import { readFileSync } from 'node:fs';
import path from 'node:path';

import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { POLICY_LAST_UPDATED } from '@/lib/legal-constants';

vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));

import SubprocessorsPage from './page';
import { PRIVACY_MODE_DISPLAY } from '@agiworkforce/types';
import { formatDaysAgoLabel } from '@agiworkforce/utils/format';

const CLOUD = PRIVACY_MODE_DISPLAY.managed.label;

const SOURCE = readFileSync(path.join(__dirname, 'page.tsx'), 'utf8');

function declaredRecipients(): string[] {
  return [...SOURCE.matchAll(/\n\s{4}name:\s*'([^']+)'/g)].map((match) => match[1] as string);
}

function flatCopy(): string {
  return document.body.textContent?.replace(/\s+/g, ' ') ?? '';
}

describe('SubprocessorsPage', () => {
  it('renders every recipient the page declares, so the list a guard reads is the list a reader sees', () => {
    render(<SubprocessorsPage />);

    const names = declaredRecipients();
    expect(names.length).toBeGreaterThan(20);
    for (const name of names) {
      expect(screen.getByText(name), `${name} is declared but not rendered`).toBeInTheDocument();
    }
  });

  it('names the gateways and the voice role that can receive a prompt or microphone audio', () => {
    render(<SubprocessorsPage />);

    expect(screen.getByText('Cheaper Inference (operated by Keak)')).toBeInTheDocument();
    expect(
      screen.getByText('Experiential Labs (operated by Resolute Labs AI, Inc.)'),
    ).toBeInTheDocument();
    expect(screen.getByText('OpenAI (dictation and Voice Mode)')).toBeInTheDocument();

    const copy = flatCopy();
    expect(copy).toMatch(
      new RegExp(`Workers AI: an inference route that can serve a ${CLOUD} chat`),
    );
    expect(copy).toMatch(
      new RegExp(`Vercel AI Gateway: an inference route that can serve a ${CLOUD}`),
    );
  });

  it('states the condition under which a gateway route carries a request, rather than implying every one does', () => {
    render(<SubprocessorsPage />);
    const copy = flatCopy();

    expect(copy).toMatch(/cheapest admissible route for the model you picked/);
    expect(copy).toMatch(/neither every request nor every model/);
  });

  it('no longer claims managed traffic always reaches those providers through OpenRouter', () => {
    render(<SubprocessorsPage />);
    const copy = flatCopy();

    expect(copy).not.toMatch(/Always, for the MiniMax, Qwen and Zhipu models/);
    expect(copy).not.toMatch(/reached through OpenRouter rather than directly/);
    expect(copy).toMatch(
      /A model whose weights are public.*goes through OpenRouter to the hosts its row names/,
    );
    expect(copy).toMatch(/keeps its weights closed goes to that developer.s own service first/);
    expect(copy).toMatch(
      /Cloud refuses an OpenRouter route that does not name the hosts allowed to serve it/,
    );
  });

  it('drops the recipient that receives nothing and records why', () => {
    render(<SubprocessorsPage />);

    expect(declaredRecipients()).not.toContain('MiniMax, Qwen and Zhipu');
    expect(flatCopy()).toMatch(new RegExp(`No MiniMax route is admitted for ${CLOUD} traffic`));
  });

  it('dates the last review of the list to the day the latest correction was found, not to the page revision', () => {
    render(<SubprocessorsPage />);
    const latestFinding = screen
      .getAllByRole('heading', { level: 3, name: /found on \d{1,2} [A-Z][a-z]+ \d{4}$/ })[0]
      ?.textContent?.match(/found on (\d{1,2} [A-Z][a-z]+) \d{4}$/)?.[1];
    const lede =
      screen
        .getByText(/^Four reviews of what actually leaves this product/)
        .textContent?.replace(/\s+/g, ' ') ?? '';

    expect(latestFinding).toBe('29 November');
    expect(lede).toContain(`21 September and ${latestFinding}, found this page had been wrong`);
    expect(lede).not.toContain(POLICY_LAST_UPDATED.subprocessors);
  });

  it('says the app and its database run on our own server, and drops the hosts that left', () => {
    render(<SubprocessorsPage />);

    expect(declaredRecipients()).not.toContain('Upstash');
    expect(declaredRecipients()).not.toContain('Fly.io');
    const copy = flatCopy();
    expect(copy).toContain('on one server, which we operate ourselves in the United States');
    expect(copy).toContain('All traffic: every request to our website, app and API passes through');
    expect(copy).toContain('It gets no new data. It still keeps the copy from the day of the move');
    expect(copy).toContain('with a key Cloudflare does not have');
  });

  it('states when the page was last updated', () => {
    render(<SubprocessorsPage />);

    const updated = document.querySelector(`time[datetime="${POLICY_LAST_UPDATED.subprocessors}"]`);
    expect(updated).toHaveTextContent(formatDaysAgoLabel(POLICY_LAST_UPDATED.subprocessors));
    expect(updated?.parentElement?.textContent).toContain('Last updated: ');
  });
});
