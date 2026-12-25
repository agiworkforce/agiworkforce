/**
 * @agiworkforce/artifacts
 *
 * Canonical cross-surface artifact mechanics and state. This package is pure
 * TypeScript: hosts inject platform I/O and own persistence/transport.
 *
 * @packageDocumentation
 */

export * from './artifact-derivation';
export * from './artifacts';
export * from './conversation-origin';
export * from './artifact-sync';
export * from './artifact-record';
export * from './artifact-store';
export * from './artifact-changes';
export * from './change-review';
export { legacyArtifactIdAdoptions, type LegacyArtifactIdAdoption } from './legacy-derived-ids';
