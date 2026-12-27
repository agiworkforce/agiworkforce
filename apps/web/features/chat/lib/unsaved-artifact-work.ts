import { translateUi } from '@agiworkforce/ui';
import i18next from 'i18next';
import { artifactTitleOf, unsentArtifactEdits } from '../stores/artifacts-store';
import { artifactIdsWithDrafts, readArtifactDraft } from './artifact-drafts';

const NAMED_TITLES = 3;

/** Whether the newest words of an artifact are only in this browser. */
export function isUnsavedArtifact(id: string): boolean {
  return readArtifactDraft(id) !== null || unsentArtifactEdits().some((edit) => edit.id === id);
}

/** Artifacts with changes that are only in this browser: open drafts, and edits the account has not confirmed. */
export function unsavedArtifactTitles(): string[] {
  const titles = new Map(unsentArtifactEdits().map(({ id, title }) => [id, title]));
  for (const id of artifactIdsWithDrafts()) {
    titles.set(id, artifactTitleOf(id) ?? translateUi('common', 'untitledArtifact', 'Untitled'));
  }
  return [...titles.values()];
}

/** What signing out here would erase, in words, or null when nothing is lost. */
export function artifactWorkLostOnLogOut(): string | null {
  const titles = unsavedArtifactTitles();
  if (titles.length === 0) return null;
  const named = titles.slice(0, NAMED_TITLES);
  if (titles.length > NAMED_TITLES) named.push(`+${titles.length - NAMED_TITLES}`);
  const list = new Intl.ListFormat(i18next.resolvedLanguage || 'en', { type: 'unit' }).format(
    named,
  );
  return translateUi(
    'common',
    'logOutLosesArtifactChanges',
    'Not saved to your account yet: {{titles}}. Logging out erases these changes from this browser, and they cannot be brought back.',
    { titles: list },
  );
}
