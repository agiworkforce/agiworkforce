import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ArtifactPreview, type ArtifactData } from './ArtifactPreview';

afterEach(cleanup);

function imageArtifact(content: string): ArtifactData {
  return { id: 'image-src-1', type: 'image', language: 'png', title: 'Launch visual', content };
}

describe('ArtifactPreview · image sources that leave this app', () => {
  it.each([
    ['protocol-relative', '//attacker.example/x.png'],
    ['backslash', '/\\attacker.example/x.png'],
    ['tab after the slash', '/\t/attacker.example/x.png'],
    ['newline after the slash', '/\n/attacker.example/x.png'],
    ['blob: of another origin', 'blob:https://attacker.example/0b9d4b5e'],
    ['javascript:', 'javascript:alert(1)'],
    ['plain http of another origin', 'http://attacker.example/x.png'],
  ])('shows no image for a %s source', (_, content) => {
    render(<ArtifactPreview artifact={imageArtifact(content)} />);

    expect(screen.queryByRole('img', { name: 'Launch visual' })).toBeNull();
  });

  it.each([
    ['path of this app', '/api/files/generated-image', '/api/files/generated-image'],
    ['https address', 'https://cdn.example/x.png', 'https://cdn.example/x.png'],
    ['inline PNG', 'data:image/png;base64,iVBORw0KGgo=', 'data:image/png;base64,iVBORw0KGgo='],
    [
      'blob: this page minted',
      `blob:${window.location.origin}/0b9d4b5e`,
      `blob:${window.location.origin}/0b9d4b5e`,
    ],
    [
      'http address of this page',
      `${window.location.origin}/api/files/x`,
      `${window.location.origin}/api/files/x`,
    ],
  ])('shows an image for a %s', (_, content, src) => {
    render(<ArtifactPreview artifact={imageArtifact(content)} />);

    expect(screen.getByRole('img', { name: 'Launch visual' })).toHaveAttribute('src', src);
  });
});
