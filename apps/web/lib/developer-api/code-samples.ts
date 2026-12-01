import CODE_SAMPLES from '@/content/api-docs/code-samples.json';
import { SITE_URL } from '@/lib/seo/site';

export const GATEWAY_BASE_URL = `${SITE_URL}/api/llm/v1`;
export const API_BASE_URL = `${SITE_URL}/api`;

export type ApiCodeSampleGroup = keyof typeof CODE_SAMPLES;

export function fillApiSample(code: string): string {
  return code
    .replaceAll('{{GATEWAY_BASE_URL}}', GATEWAY_BASE_URL)
    .replaceAll('{{API_BASE_URL}}', API_BASE_URL);
}

export function apiCodeSample(group: string, name: string): string | null {
  const samples = (CODE_SAMPLES as Record<string, Record<string, string> | undefined>)[group];
  const code = samples?.[name];
  return code === undefined ? null : fillApiSample(code);
}

export { CODE_SAMPLES };
