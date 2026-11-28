import type { ArtifactData } from './ArtifactPreview';

export const INLINE_ARTIFACT_MAX_CHARS = 12_000;

const INLINE_ARTIFACT_TYPES: ReadonlySet<ArtifactData['type']> = new Set(['html', 'react']);

export function fitsInline(type: ArtifactData['type'], content: string): boolean {
  return INLINE_ARTIFACT_TYPES.has(type) && content.length <= INLINE_ARTIFACT_MAX_CHARS;
}

export function rendersInline(
  artifact: Pick<ArtifactData, 'type' | 'content' | 'interrupted' | 'generatedFile'>,
): boolean {
  return (
    !artifact.generatedFile && !artifact.interrupted && fitsInline(artifact.type, artifact.content)
  );
}
