import { describe, expect, it } from 'vitest';
import {
  ARTIFACT_CSP_CONTENT,
  ARTIFACT_WEBRTC_GUARD_SCRIPT,
  ARTIFACT_WEBRTC_GUARD_SOURCE,
} from '@agiworkforce/types';

import { buildArtifactPreviewDocument } from '../artifacts/artifact-render';
import { withFallbackDocumentGuards } from '../SandboxedIframe';

const ARTIFACT_SCRIPT = '<script>window.__artifactRan = true;</script>';

const DOCUMENTS: ReadonlyArray<readonly [string, string]> = [
  ['a bare fragment', `<p>hi</p>${ARTIFACT_SCRIPT}`],
  ['a document without a head', `<html><body>${ARTIFACT_SCRIPT}</body></html>`],
  [
    'a document whose head opens with a script',
    `<!DOCTYPE html><html><head>${ARTIFACT_SCRIPT}</head><body></body></html>`,
  ],
  ['a react preview', buildArtifactPreviewDocument('react', 'export default () => <p>x</p>;')],
];

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html');
}

describe('the srcdoc fallback document', () => {
  it.each(DOCUMENTS)('runs the WebRTC guard before any other script in %s', (_label, input) => {
    const out = withFallbackDocumentGuards(input);
    expect(out.split(ARTIFACT_WEBRTC_GUARD_SCRIPT)).toHaveLength(2);

    const scripts = Array.from(parse(out).querySelectorAll('script'));
    expect(scripts[0]?.textContent).toBe(ARTIFACT_WEBRTC_GUARD_SOURCE);
    expect(scripts[0]?.closest('head')).not.toBeNull();
    for (const script of scripts.slice(1)) {
      expect(
        scripts[0]!.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    }
  });

  it.each(DOCUMENTS)(
    'carries the canonical artifact policy, with webrtc blocked, ahead of everything in %s',
    (_label, input) => {
      const head = parse(withFallbackDocumentGuards(input)).head;
      const first = head.firstElementChild;
      expect(first?.getAttribute('http-equiv')).toBe('Content-Security-Policy');
      expect(first?.getAttribute('content')).toBe(ARTIFACT_CSP_CONTENT);
      expect(ARTIFACT_CSP_CONTENT).toContain("webrtc 'block'");
    },
  );

  it('keeps the stricter policy a builder already set, since a second policy only narrows', () => {
    const svg = buildArtifactPreviewDocument('svg', '<svg><rect width="1" height="1"/></svg>');
    const policies = Array.from(
      parse(withFallbackDocumentGuards(svg)).querySelectorAll(
        'meta[http-equiv="Content-Security-Policy"]',
      ),
    ).map((meta) => meta.getAttribute('content'));
    expect(policies).toEqual([
      ARTIFACT_CSP_CONTENT,
      "default-src 'none'; style-src 'unsafe-inline';",
    ]);
  });

  it('leaves an empty document empty', () => {
    expect(withFallbackDocumentGuards('')).toBe('');
  });
});
