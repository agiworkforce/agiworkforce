const TABULAR_TYPES: ReadonlySet<string> = new Set(['spreadsheet', 'table', 'csv']);
const TABULAR_LANGUAGES: ReadonlySet<string> = new Set(['csv', 'tsv']);

/** A sheet taken from a code block in an answer arrives typed as code, with only its language to tell. */
export function isTabularArtifact(artifact: {
  type: string;
  language?: string | null | undefined;
}): boolean {
  return (
    TABULAR_TYPES.has(artifact.type) ||
    (artifact.type === 'code' && TABULAR_LANGUAGES.has(artifact.language?.toLowerCase() ?? ''))
  );
}
