import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { AgentActivityTimeline } from '../AgentActivityTimeline';
import type { AgentActivityState } from '@agiworkforce/client-runtime';

afterEach(cleanup);

function withArtifact(uri: string): AgentActivityState {
  return {
    schemaVersion: 1,
    sessionId: 'session-unsafe',
    turnId: 'turn-unsafe',
    lastSequence: 2,
    status: 'completed',
    startedAtMs: 1_000,
    updatedAtMs: 3_500,
    completedAtMs: 3_500,
    stopReason: 'end-turn',
    entries: [
      {
        kind: 'artifact',
        id: 'artifact:report-1',
        artifactId: 'report-1',
        name: 'research-report.html',
        mimeType: 'text/html',
        uri,
        sizeBytes: 4_096,
        emittedAtMs: 3_000,
      },
    ],
  };
}

describe('AgentActivityTimeline · shared artifact uris that are not a local path or http(s)', () => {
  it.each([
    ['javascript:', 'javascript:alert(document.cookie)'],
    ['data:', 'data:text/html,<script>alert(1)</script>'],
    ['host-less', 'attacker.example/report.html'],
    ['protocol-relative', '//attacker.example/report.html'],
    ['backslash', '/\\attacker.example/report.html'],
    ['tab after the slash', '/\t/attacker.example/report.html'],
    ['sentinel host, protocol-relative', '//in-app.invalid/report.html'],
    ['sentinel host, backslash', '/\\in-app.invalid/report.html'],
    ['sentinel host, tab', '/\t/in-app.invalid/report.html'],
    ['sentinel host with credentials', '//u:p@in-app.invalid/report.html'],
    ['newline after the slash', '/\n/attacker.example/report.html'],
  ])('names a %s artifact as plain text', (_, uri) => {
    render(<AgentActivityTimeline activity={withArtifact(uri)} defaultExpanded />);

    expect(screen.getAllByText('research-report.html').length).toBeGreaterThan(0);
    expect(screen.queryByRole('link', { name: /research-report\.html/i })).toBeNull();
  });

  it.each([
    ['a local path', '/api/files/report-1'],
    ['an https address', 'https://files.example.org/report.html'],
  ])('links %s', (_, uri) => {
    render(<AgentActivityTimeline activity={withArtifact(uri)} defaultExpanded />);

    expect(screen.getByRole('link', { name: /research-report\.html/i }).getAttribute('href')).toBe(
      uri,
    );
  });
});
