import { describe, expect, it } from 'vitest';

import { functionSearchSourceLists as fixtures } from '../__fixtures__/function-search-source-lists';
import { citationForMarker, collectMessageResearchSources } from '../message-sources';
import { reconcileCitationMarkersFromSourceList, stripTrailingSourceList } from '../report-sources';

type Fixture = (typeof fixtures)[keyof typeof fixtures];

const SOURCES_HEADING = '\nSources:';

const threeDeliveredSources = [
  { url: 'https://a.com/alpha', title: 'Alpha report', citationIndex: 1 },
  { url: 'https://b.com/beta', title: 'Beta analysis', citationIndex: 2 },
  { url: 'https://c.com/gamma', title: 'Gamma thing explained', citationIndex: 3 },
];

function bodyMarkers(markdown: string): number[] {
  const body = markdown.slice(0, markdown.indexOf(SOURCES_HEADING));
  return [...body.matchAll(/\[(\d{1,3})\]/g)].map((match) => Number(match[1]));
}

function storedUrl(fixture: Fixture, position: number): string {
  const source = fixture.searchResults.find((result) => result.position === position);
  if (!source) throw new Error(`fixture has no stored source ${position}`);
  return source.url;
}

/** The page each body marker opens, in reading order, after the answer is prepared for display. */
function chipTargets(fixture: Fixture): Array<string | undefined> | null {
  const { citationsByMarker } = collectMessageResearchSources(
    { searchResults: fixture.searchResults },
    fixture.content,
  );
  const reconciled = reconcileCitationMarkersFromSourceList(fixture.content, citationsByMarker);
  if (!reconciled.canLinkNumericCitations) return null;
  return bodyMarkers(reconciled.markdown).map((n) => citationForMarker(citationsByMarker, n)?.url);
}

function expectedTargets(fixture: Fixture, meant: Record<number, number>): string[] {
  return bodyMarkers(fixture.content).map((n) => storedUrl(fixture, meant[n] ?? n));
}

describe('a model-written source list on the function search path', () => {
  it('keeps every chip when the list names sites without full URLs but keeps the tool numbers', () => {
    const fixture = fixtures.worldCupHostNames;
    const targets = chipTargets(fixture);

    expect(targets).not.toBeNull();
    expect(targets).toEqual(expectedTargets(fixture, {}));
    expect(targets?.length).toBe(20);
  });

  it('opens the page a renumbered list names by outlet and title, not the stored page at that number', () => {
    const fixture = fixtures.monitorsRenumberedFirstRun;

    expect(chipTargets(fixture)).toEqual(expectedTargets(fixture, { 3: 5, 5: 7 }));
    expect(chipTargets(fixture)).not.toContain(storedUrl(fixture, 3));
  });

  it('follows a second renumbering of the same sources', () => {
    const fixture = fixtures.monitorsRenumberedSecondRun;

    expect(chipTargets(fixture)).toEqual(expectedTargets(fixture, { 2: 5, 3: 7 }));
  });

  it('keeps every chip when the stored row lost a source the answer never cites', () => {
    const fixture = fixtures.worldCupHostNames;
    const cut = {
      ...fixture,
      searchResults: fixture.searchResults.filter((result) => result.position !== 11),
    };

    expect(chipTargets(cut)).toEqual(expectedTargets(fixture, {}));
  });

  it('keeps the other chips when a renumbered list has a vague entry the answer never cites', () => {
    const fixture = fixtures.monitorsRenumberedFirstRun;
    const vague = {
      ...fixture,
      content: fixture.content.replace(
        '[1] RTINGS.com, "The 5 Best 4K Monitors of 2026" (updated Dec 9, 2026)',
        '[1] A list I skimmed',
      ),
    };

    expect(chipTargets(vague)).toEqual(expectedTargets(fixture, { 3: 5, 5: 7 }));
  });

  it('still strips the trailing list when an uncited entry is kept as plain text', () => {
    const fixture = fixtures.monitorsRenumberedFirstRun;
    const vague = fixture.content.replace(
      '[1] RTINGS.com, "The 5 Best 4K Monitors of 2026" (updated Dec 9, 2026)',
      '[1] A list I skimmed',
    );
    const { citationsByMarker } = collectMessageResearchSources(
      { searchResults: fixture.searchResults },
      vague,
    );
    const reconciled = reconcileCitationMarkersFromSourceList(vague, citationsByMarker);

    expect(reconciled.markdown).toContain('\\[1\\] A list I skimmed');
    expect(stripTrailingSourceList(reconciled.markdown)).not.toContain('Sources:');
  });

  it('turns linking off when a renumbered list leaves a cited number unresolved', () => {
    const fixture = fixtures.monitorsRenumberedFirstRun;
    const vague = {
      ...fixture,
      content: fixture.content.replace(
        '[3] Wirecutter (NYT), "The Best 27-Inch Monitor" (updated Mar 16, 2026)',
        '[3] A review I read',
      ),
    };

    expect(chipTargets(vague)).toBeNull();
  });

  it('keeps the stored number for an entry no clue resolves when the rest agree with it', () => {
    const fixture = fixtures.worldCupHostNames;
    const { citationsByMarker } = collectMessageResearchSources(
      { searchResults: fixture.searchResults },
      fixture.content,
    );
    const answer =
      'The format was explained in the ticketing help centre [8].\n\nSources:\n[1] FOX Sports, foxsports.com/soccer/fifa-world-cup\n[8] FIFA ticketing help centre, format article';

    const reconciled = reconcileCitationMarkersFromSourceList(answer, citationsByMarker);

    expect(reconciled.canLinkNumericCitations).toBe(true);
    expect(citationForMarker(citationsByMarker, bodyMarkers(reconciled.markdown)[0]!)?.url).toBe(
      storedUrl(fixture, 8),
    );
  });

  it('turns linking off when no entry names a delivered source', () => {
    const answer =
      'Claim one [1]. Claim two [2].\n\nSources:\n[1] Reuters report on trade\n[2] Bloomberg analysis';

    const reconciled = reconcileCitationMarkersFromSourceList(answer, threeDeliveredSources);

    expect(reconciled).toEqual({ markdown: answer, canLinkNumericCitations: false });
  });

  it('turns linking off when an entry names one source by site and another by title', () => {
    const answer =
      'Claim one [1]. Claim two [2].\n\nSources:\n1. Gamma thing, a.com stuff\n2. b.com/beta';

    const reconciled = reconcileCitationMarkersFromSourceList(answer, threeDeliveredSources);

    expect(reconciled).toEqual({ markdown: answer, canLinkNumericCitations: false });
  });

  it('still keeps the tool numbers when one entry names its own source and another is vague', () => {
    const answer =
      'Claim one [1]. Claim two [2].\n\nSources:\n[1] a.com/alpha\n[2] An analysis I read';

    const reconciled = reconcileCitationMarkersFromSourceList(answer, threeDeliveredSources);

    expect(reconciled.canLinkNumericCitations).toBe(true);
    expect(reconciled.markdown).toContain('Claim one [1]. Claim two [2].');
  });

  it('reads a source list entry full of unclosed brackets in linear time', () => {
    const fixture = fixtures.worldCupHostNames;
    const { citationsByMarker } = collectMessageResearchSources(
      { searchResults: fixture.searchResults },
      fixture.content,
    );
    const answer = `Claim [1].\n\nSources:\n[1] ${'('.repeat(60_000)}`;

    const started = performance.now();
    reconcileCitationMarkersFromSourceList(answer, citationsByMarker);
    expect(performance.now() - started).toBeLessThan(500);
  });
});
