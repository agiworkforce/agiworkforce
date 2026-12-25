import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SYSTEM = readFileSync(resolve(__dirname, '..', 'system.css'), 'utf8');
const COMPANY_DIR = resolve(__dirname, '..', '..', '..', '..', 'site', 'company');
const COMPANY = readdirSync(COMPANY_DIR)
  .filter((file) => file.endsWith('.css'))
  .map((file) => readFileSync(resolve(COMPANY_DIR, file), 'utf8'))
  .join('\n');

function rule(css: string, selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} is defined`).toBeGreaterThanOrEqual(0);
  return css.slice(start, css.indexOf('}', start));
}

describe('public form fields share one shape', () => {
  it('sets the field geometry once, in the design system', () => {
    const base = rule(SYSTEM, "[data-design='agi'] .agi-ds-input");
    expect(base).toContain('border-radius: var(--agi-radius-control)');
    expect(base).toContain('padding: var(--space-3) var(--space-4)');
    expect(base).toContain('font-size: var(--agi-text-md)');
  });

  it('leaves a page family no field of its own', () => {
    expect(COMPANY).not.toBe('');
    expect(COMPANY).not.toContain('.agi-ds-input');
  });
});
