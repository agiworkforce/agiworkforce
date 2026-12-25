import assert from 'node:assert/strict';
import test from 'node:test';

import { inventoryErrors, portsIn } from './check-service-inventory.mjs';

const COMPOSE = 'services:\n  web:\n    ports: ["127.0.0.1:8080:8080"]\n';
const files = {
  'infrastructure/self-host/compose.yaml': COMPOSE,
  'docker-compose.yml': 'services:\n  postgres:\n    ports: ["127.0.0.1:5432:5432"]\n',
  'apps/web/lib/config/dependency-readiness.ts': "    id: 'billing',\n",
  'vercel.json': '{"crons":[{},{}]}',
  '.nvmrc': '24\n',
  'package.json': '{\n  "packageManager": "pnpm@10.1.0"\n}',
  'rust-toolchain.toml': 'channel = "1.2.3"\n',
  'services/relay/src/index.ts': 'export const DEFAULT_PORT = 4000;\n',
};
const document = `
## Every program that listens

| Program | Port |
| --- | --- |
| \`web\` | 8080 |
| \`postgres\` | 5432 |
| \`services/relay\` | 4000 |

## Every company the product calls

| Name | Who |
| --- | --- |
| \`billing\` | Stripe |

The 2 scheduled jobs run too.

### Versions

| Tool | Version | Owned by |
| --- | --- | --- |
| Node.js | 24 | .nvmrc |
| pnpm | 10.1.0 | package.json |
| Rust | 1.2.3 | rust-toolchain.toml |
`;
const errorsFor = (changes = {}, text = document) => {
  const all = { ...files, ...changes };
  return inventoryErrors({ document: text, files: Object.keys(all), read: (file) => all[file] });
};

test('a document that names everything passes', () => {
  assert.deepEqual(errorsFor(), []);
});

test('a new service, port, company, job or version without a row fails', () => {
  const cases = [
    [{ 'docker-compose.yml': 'services:\n  mail:\n    ports: ["127.0.0.1:1025:1025"]\n' }, /mail/],
    [{ 'services/queue/src/index.ts': '' }, /services\/queue has no row/],
    [{ 'apps/cli/src/serve.rs': 'const SERVE_PORT: u16 = 9191;' }, /9191/],
    [{ 'services/relay/Dockerfile': 'EXPOSE 4100\n' }, /4100/],
    [{ 'apps/web/lib/config/dependency-readiness.ts': "    id: 'maps',\n" }, /maps/],
    [{ 'vercel.json': '{"crons":[{}]}' }, /1 scheduled jobs/],
    [{ '.nvmrc': '26\n' }, /Node\.js is 26/],
  ];
  for (const [change, expected] of cases) assert.match(errorsFor(change).join('\n'), expected);
});

test('only ports a shipped program opens count', () => {
  assert.deepEqual(
    portsIn('apps/a/src/x.ts', 'const EXPORT_LIMIT = 5000; const MAX_REPORT = 9000;'),
    [],
  );
  assert.deepEqual(portsIn('apps/a/src/x.test.ts', 'const PORT = 5000;'), []);
  assert.deepEqual(portsIn('apps/a/src/x.rs', '#[cfg(test)]\nconst PORT: u16 = 5000;'), []);
  assert.deepEqual(portsIn('apps/a/package.json', '{"scripts":{"dev":"next dev --port 3100"}}'), [
    '3100',
  ]);
});
