import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';

import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';

import { buildArtifactRenderPayload } from '@/features/chat/components/artifacts/artifact-render';

const REPO_ROOT = join(__dirname, '..', '..', '..', '..');
const TODO_ARTIFACT = readFileSync(join(__dirname, 'fixtures', 'todo-list-artifact.html'), 'utf8');

function rendererShim(): (html: string) => string {
  const renderer = readFileSync(join(REPO_ROOT, 'infrastructure', 'sandbox', 'index.html'), 'utf8');
  const start = renderer.indexOf('function installAgiRuntime(');
  const end = renderer.indexOf('function rejectPendingRuntime', start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);
  return runInNewContext(`${renderer.slice(start, end)}; withRuntimeShim;`) as (
    html: string,
  ) => string;
}

function mountLikeTheRenderer(content: string): Document {
  const payload = buildArtifactRenderPayload('html', content);
  if (payload.kind !== 'html' || typeof payload.html !== 'string') {
    throw new Error('expected an html render payload');
  }
  const dom = new JSDOM(rendererShim()(payload.html), {
    runScripts: 'dangerously',
    url: 'https://sandbox.example/',
  });
  return dom.window.document;
}

describe('an interactive HTML artifact keeps its script through the sandbox wrapping', () => {
  // The W06 re-run dashboards: ids that are also document or form property
  // names were stripped, so `$('reset')` was null and the page stayed empty.
  it('keeps ids named like document properties, so the page script finds them', () => {
    const doc = mountLikeTheRenderer(`<!doctype html><html><head><title>Ops</title></head><body>
<button id="reset" type="button">Reset</button>
<table><thead><tr id="head"></tr></thead><tbody id="rows"></tbody></table>
<script>
const $ = (id) => document.getElementById(id);
$('reset').addEventListener('click', () => {});
$('head').innerHTML = '<th>Station</th>';
$('rows').innerHTML = '<tr><td>Market Square</td></tr>';
</script></body></html>`);

    expect(doc.getElementById('reset')).not.toBeNull();
    expect(doc.querySelectorAll('#rows tr')).toHaveLength(1);
    expect(doc.querySelector('#head th')?.textContent).toBe('Station');
  });

  it('keeps the inline script whose strings contain markup', () => {
    const payload = buildArtifactRenderPayload('html', TODO_ARTIFACT);

    expect(payload.kind === 'html' && payload.html).toContain('$("addForm").addEventListener');
    expect(payload.kind === 'html' && payload.html).toContain('<strong>${left}</strong>');
  });

  it('writes its count line and empty-list line at load', () => {
    const doc = mountLikeTheRenderer(TODO_ARTIFACT);

    expect(doc.getElementById('count')?.textContent).toBe('Nothing here yet.');
    expect(doc.getElementById('list')?.textContent).toBe(
      'Your list is empty. Add your first item above.',
    );
  });

  it('adds an item when its form is submitted', () => {
    const doc = mountLikeTheRenderer(TODO_ARTIFACT);
    const input = doc.getElementById('newItem') as HTMLInputElement;
    const form = doc.getElementById('addForm') as HTMLFormElement;

    input.value = 'Buy milk';
    form.requestSubmit();

    expect(input.value).toBe('');
    expect(doc.querySelector('#list .text')?.textContent).toBe('Buy milk');
    expect(doc.getElementById('count')?.textContent).toBe('1 item left · 0 done');
  });
});
