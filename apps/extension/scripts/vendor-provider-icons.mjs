#!/usr/bin/env node
/* global console, process */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const outDir = resolve(__dirname, '../icons/providers');
const simpleIconsDir = resolve(__dirname, '../../../node_modules/simple-icons/icons');

const OPENAI_PATH =
  'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z';

const PROVIDER_ICONS = [
  { id: 'anthropic', simpleId: 'anthropic', color: '#D4A27F' },
  { id: 'google', simpleId: 'google', color: '#4285F4' },
  { id: 'deepseek', simpleId: 'deepseek', color: '#4D6BFE' },
  { id: 'perplexity', simpleId: 'perplexity', color: '#1FB8CD' },
  { id: 'qwen', simpleId: 'qwen', color: '#615CED' },
  { id: 'moonshot', simpleId: 'moonshotai', color: '#16A34A' },
  { id: 'ollama', simpleId: 'ollama', color: '#333333' },
  { id: 'mistral', simpleId: 'mistralai', color: '#F7A41D' },
  // simple-icons carries no OpenAI mark; this is the glyph the shared web ProviderMark draws.
  { id: 'openai', simpleId: null, color: '#10A37F', path: OPENAI_PATH },
  { id: 'xai', simpleId: null, color: '#1A1A1A' },
  { id: 'zhipu', simpleId: 'zdotai', color: '#3B82F6' },
  { id: 'lmstudio', simpleId: 'lmstudio', color: '#7C3AED' },
  { id: 'custom-openai-compatible', simpleId: null, color: '#71717A' },
  { id: 'managed_cloud', simpleId: null, color: '#F59E0B', shape: 'cloud' },
  { id: 'open_router', simpleId: null, color: '#71717A', letter: 'OR' },
  { id: 'nvidia_nim', simpleId: 'nvidia', color: '#76B900' },
  { id: 'runway', simpleId: null, color: '#71717A', letter: 'R' },
];

const args = process.argv.slice(2);
const check = args.includes('--check');
const selected = new Set(args.filter((arg) => arg !== '--check'));
for (const id of selected) {
  if (!PROVIDER_ICONS.some((provider) => provider.id === id))
    throw new Error(`Unknown provider: ${id}`);
}
if (!check) mkdirSync(outDir, { recursive: true });

function makeCircleSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16">
  <circle cx="12" cy="12" r="10" fill="${color}"/>
</svg>`;
}

function makeLetterSvg(color, letter) {
  const fontSize = letter.length > 1 ? 8.5 : 11;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16">
  <circle cx="12" cy="12" r="10" fill="${color}"/>
  <text x="12" y="12" text-anchor="middle" dominant-baseline="central" font-family="system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="700" fill="#FFFFFF">${letter}</text>
</svg>`;
}

function makeCloudSvg(color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16">
  <path fill="${color}" d="M19.35 10.04A7.49 7.49 0 0 0 12 4C9.11 4 6.6 5.64 5.35 8.04A5.994 5.994 0 0 0 0 14c0 3.31 2.69 6 6 6h13c2.76 0 5-2.24 5-5 0-2.64-2.05-4.78-4.65-4.96z"/>
</svg>`;
}

function wrapSimpleIconSvg(raw, color) {
  return raw
    .replace(/fill="currentColor"/g, `fill="${color}"`)
    .replace(/(<svg[^>]*?)>/, (_m, tag) => {
      const noWH = tag.replace(/\s+width="[^"]*"/, '').replace(/\s+height="[^"]*"/, '');
      const fill = /\sfill=/.test(noWH) ? '' : ` fill="${color}"`;
      return `${noWH}${fill} width="16" height="16">`;
    });
}

let copied = 0;
let generated = 0;

function makePathSvg(color, path) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="16" height="16">
  <path fill="${color}" d="${path}"/>
</svg>`;
}

function makeGeneratedSvg({ color, letter, shape, path }) {
  if (path) return makePathSvg(color, path);
  if (shape === 'cloud') return makeCloudSvg(color);
  if (letter) return makeLetterSvg(color, letter);
  return makeCircleSvg(color);
}

for (const { id, simpleId, color, letter, shape, path } of PROVIDER_ICONS) {
  if (selected.size > 0 && !selected.has(id)) continue;
  const outPath = resolve(outDir, `${id}.svg`);
  let svg;

  if (simpleId !== null) {
    const srcPath = resolve(simpleIconsDir, `${simpleId}.svg`);
    if (existsSync(srcPath)) {
      const raw = readFileSync(srcPath, 'utf8');
      svg = wrapSimpleIconSvg(raw, color);
      copied++;
    } else {
      if (selected.size > 0) {
        console.error(`simple-icons/${simpleId}.svg not found for ${id}`);
        process.exitCode = 1;
        continue;
      }
      svg = makeGeneratedSvg({ color, letter, shape, path });
      generated++;
    }
  } else {
    svg = makeGeneratedSvg({ color, letter, shape, path });
    generated++;
  }
  if (check) {
    if (!existsSync(outPath) || readFileSync(outPath, 'utf8') !== svg) {
      console.error(`[outdated] ${id}.svg`);
      process.exitCode = 1;
    } else {
      console.log(`[checked] ${id}.svg`);
    }
  } else {
    writeFileSync(outPath, svg, 'utf8');
    console.log(`[wrote] ${id}.svg`);
  }
}

console.log(`\nDone: ${copied} official, ${generated} generated, ${check ? 'checked' : 'written'}`);
