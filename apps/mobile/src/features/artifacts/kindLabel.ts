import type { MobileArtifact } from './types';

export function artifactKindLabel(artifact: Pick<MobileArtifact, 'kind' | 'language'>): string {
  if (artifact.language) return artifact.language;
  return artifact.kind.charAt(0).toUpperCase() + artifact.kind.slice(1);
}
