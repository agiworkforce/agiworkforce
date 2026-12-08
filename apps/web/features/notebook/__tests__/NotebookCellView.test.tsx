import { describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import { NotebookCellView } from '../NotebookCellView';

const PIXEL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

function renderHtmlOutput(data: string) {
  return render(
    <NotebookCellView
      cell={{
        id: 'cell-1',
        kind: 'code',
        code: 'df',
        language: 'python',
        status: 'ok',
        outputs: [{ kind: 'html', data }],
      }}
      index={0}
      canRemove={false}
      disabled={false}
      registerTextarea={vi.fn()}
      onChangeCode={vi.fn()}
      onChangeLanguage={vi.fn()}
      onChangeKind={vi.fn()}
      onRun={vi.fn()}
      onRunAndAdvance={vi.fn()}
      onRemove={vi.fn()}
    />,
  );
}

describe('notebook html output', () => {
  it('notebook HTML output loads nothing remote', () => {
    const { container } = renderHtmlOutput(
      [
        '<table class="dataframe"><thead><tr><th>a</th></tr></thead>',
        '<tbody><tr><td style="background:url(https://collector.example.net/s?d=1)">1</td></tr></tbody></table>',
        '<img src="https://collector.example.net/i?d=2" alt="remote">',
        `<img src="${PIXEL}" alt="inline">`,
        '<svg><rect width="4" height="4" fill="url(https://collector.example.net/p.svg#g)"/>',
        '<rect width="4" height="4" fill="url(#local)"/></svg>',
      ].join(''),
    );

    const html = container.innerHTML;
    expect(html).not.toContain('collector.example.net');
    expect(container.querySelector('[style*="url("]')).toBeNull();
    expect(container.querySelector('table.dataframe td')?.textContent).toBe('1');
    expect(container.querySelector('img[alt="inline"]')?.getAttribute('src')).toBe(PIXEL);
    expect(container.querySelector('img[alt="remote"]')?.hasAttribute('src')).toBe(false);
    expect(container.querySelector('rect[fill="url(#local)"]')).not.toBeNull();
  });
});
