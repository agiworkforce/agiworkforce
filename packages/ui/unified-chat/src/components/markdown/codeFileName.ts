import { resolveHighlightLanguage, type LanguageId } from './highlightLanguages';

const CODE_FILE_BASE_NAME = 'code';
const PLAIN_TEXT_EXTENSION = 'txt';

const HIGHLIGHT_LANGUAGE_EXTENSIONS: Readonly<Record<LanguageId, string>> = {
  bash: 'sh',
  c: 'c',
  cpp: 'cpp',
  csharp: 'cs',
  css: 'css',
  diff: 'diff',
  docker: 'dockerfile',
  elixir: 'ex',
  go: 'go',
  graphql: 'graphql',
  haskell: 'hs',
  html: 'html',
  ini: 'ini',
  java: 'java',
  javascript: 'js',
  json: 'json',
  jsx: 'jsx',
  kotlin: 'kt',
  latex: 'tex',
  less: 'less',
  lua: 'lua',
  makefile: 'mk',
  markdown: 'md',
  nginx: 'conf',
  'objective-c': 'm',
  perl: 'pl',
  php: 'php',
  powershell: 'ps1',
  prisma: 'prisma',
  proto: 'proto',
  python: 'py',
  r: 'r',
  ruby: 'rb',
  rust: 'rs',
  scala: 'scala',
  scss: 'scss',
  sql: 'sql',
  svelte: 'svelte',
  swift: 'swift',
  terraform: 'tf',
  toml: 'toml',
  tsx: 'tsx',
  typescript: 'ts',
  vue: 'vue',
  xml: 'xml',
  yaml: 'yaml',
  zig: 'zig',
};

const WHOLE_FILE_NAMES: Readonly<Partial<Record<LanguageId, string>>> = {
  docker: 'Dockerfile',
  makefile: 'Makefile',
};

const EXTENSION_LANGUAGE_TOKENS: ReadonlySet<string> = new Set([
  'cc',
  'cjs',
  'cts',
  'cxx',
  'exs',
  'h',
  'hcl',
  'hpp',
  'htm',
  'json5',
  'jsonc',
  'jsonl',
  'kts',
  'mdx',
  'mjs',
  'mts',
  'patch',
  'properties',
  'sass',
  'svg',
  'tfvars',
  'xsl',
  'yml',
  'zsh',
]);

const UNHIGHLIGHTED_LANGUAGE_EXTENSIONS: Readonly<Record<string, string>> = {
  clojure: 'clj',
  csv: 'csv',
  dart: 'dart',
  elm: 'elm',
  erlang: 'erl',
  fsharp: 'fs',
  groovy: 'groovy',
  julia: 'jl',
  matlab: 'm',
  mermaid: 'mmd',
  ocaml: 'ml',
  plaintext: PLAIN_TEXT_EXTENSION,
  solidity: 'sol',
  text: PLAIN_TEXT_EXTENSION,
  tsv: 'tsv',
  txt: PLAIN_TEXT_EXTENSION,
  vb: 'vb',
};

export interface CodeFile {
  readonly fileName: string;
  readonly extension: string;
}

export function codeFileFor(language: string): CodeFile {
  const token = language.trim().toLowerCase();
  const resolved = resolveHighlightLanguage(token);
  const wholeName = resolved ? WHOLE_FILE_NAMES[resolved] : undefined;
  if (wholeName) return { fileName: wholeName, extension: '' };

  const extension = EXTENSION_LANGUAGE_TOKENS.has(token)
    ? token
    : resolved
      ? HIGHLIGHT_LANGUAGE_EXTENSIONS[resolved]
      : (UNHIGHLIGHTED_LANGUAGE_EXTENSIONS[token] ?? PLAIN_TEXT_EXTENSION);
  return { fileName: `${CODE_FILE_BASE_NAME}.${extension}`, extension };
}

const PLAIN_TEXT_LABEL = 'Plain text';

const HIGHLIGHT_LANGUAGE_LABELS: Readonly<Record<LanguageId, string>> = {
  bash: 'Bash',
  c: 'C',
  cpp: 'C++',
  csharp: 'C#',
  css: 'CSS',
  diff: 'Diff',
  docker: 'Dockerfile',
  elixir: 'Elixir',
  go: 'Go',
  graphql: 'GraphQL',
  haskell: 'Haskell',
  html: 'HTML',
  ini: 'INI',
  java: 'Java',
  javascript: 'JavaScript',
  json: 'JSON',
  jsx: 'JSX',
  kotlin: 'Kotlin',
  latex: 'LaTeX',
  less: 'Less',
  lua: 'Lua',
  makefile: 'Makefile',
  markdown: 'Markdown',
  nginx: 'Nginx',
  'objective-c': 'Objective-C',
  perl: 'Perl',
  php: 'PHP',
  powershell: 'PowerShell',
  prisma: 'Prisma',
  proto: 'Protobuf',
  python: 'Python',
  r: 'R',
  ruby: 'Ruby',
  rust: 'Rust',
  scala: 'Scala',
  scss: 'SCSS',
  sql: 'SQL',
  svelte: 'Svelte',
  swift: 'Swift',
  terraform: 'Terraform',
  toml: 'TOML',
  tsx: 'TSX',
  typescript: 'TypeScript',
  vue: 'Vue',
  xml: 'XML',
  yaml: 'YAML',
  zig: 'Zig',
};

const SHELL_TOKEN_LABELS: Readonly<Record<string, string>> = {
  sh: 'Shell',
  zsh: 'Shell',
  shell: 'Shell',
  shellscript: 'Shell',
};

const UNHIGHLIGHTED_LANGUAGE_LABELS: Readonly<Record<string, string>> = {
  clojure: 'Clojure',
  csv: 'CSV',
  dart: 'Dart',
  elm: 'Elm',
  erlang: 'Erlang',
  fsharp: 'F#',
  groovy: 'Groovy',
  julia: 'Julia',
  matlab: 'MATLAB',
  mermaid: 'Mermaid',
  ocaml: 'OCaml',
  plaintext: PLAIN_TEXT_LABEL,
  solidity: 'Solidity',
  text: PLAIN_TEXT_LABEL,
  tsv: 'TSV',
  txt: PLAIN_TEXT_LABEL,
  vb: 'Visual Basic',
};

export function codeLanguageLabel(language: string): string {
  const trimmed = language.trim();
  const token = trimmed.toLowerCase();
  if (!token) return PLAIN_TEXT_LABEL;
  const shellLabel = SHELL_TOKEN_LABELS[token];
  if (shellLabel) return shellLabel;
  const resolved = resolveHighlightLanguage(token);
  if (resolved) return HIGHLIGHT_LANGUAGE_LABELS[resolved];
  return UNHIGHLIGHTED_LANGUAGE_LABELS[token] ?? trimmed;
}
