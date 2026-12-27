import { test } from 'node:test';
import assert from 'node:assert/strict';

import { foreignLogoAddresses, isShippedSource } from './check-connector-logos.mjs';

const ANYWHERE = 'packages/ui/unified-chat/src/components/Anything.tsx';
const IN_A_LIST = 'apps/web/features/connectors/components/Row.tsx';

test('a logo address of another company fails in any shipped file', () => {
  for (const address of [
    'https://www.google.com/s2/favicons?domain=canva.com&sz=64',
    'https://t0.gstatic.com/faviconV2?url=https://example.com',
    'https://upload.wikimedia.org/wikipedia/commons/a/a8/Logo.svg',
    'https://a.slack-edge.com/80588/marketing/img/icons/icon.png',
    'https://cdn.simpleicons.org/slack',
    'https://icons.duckduckgo.com/ip3/example.com.ico',
  ]) {
    const source = `const a = 1;\nconst logo = '${address}';\n`;
    assert.deepEqual(foreignLogoAddresses(ANYWHERE, source), [
      { path: ANYWHERE, line: 2, address },
    ]);
  }
});

test('fonts, links and our own routes are not logos', () => {
  const source = [
    "@import 'https://fonts.gstatic.com/s/x.woff2';",
    "const docs = 'https://www.google.com/search?q=x';",
    "const own = '/api/favicon?domain=example.com';",
  ].join('\n');
  assert.deepEqual(foreignLogoAddresses(ANYWHERE, source), []);
});

test('a picture of any other server fails where connectors and plugins are listed', () => {
  const source = "const logo = 'https://cdn.example.com/brand/logo.svg';";
  assert.equal(foreignLogoAddresses(IN_A_LIST, source).length, 1);
  assert.equal(foreignLogoAddresses(ANYWHERE, source).length, 0);
});

test('the components that draw the logos name no address at all', () => {
  const source = "const logo = 'https://cdn.example.com/brand';";
  assert.equal(
    foreignLogoAddresses('apps/mobile/src/features/settings/ConnectorLogo.tsx', source).length,
    1,
  );
});

test('tests and fixtures may name such an address, shipped sources of every app may not', () => {
  assert.equal(isShippedSource('apps/web/features/a/__tests__/x.test.tsx'), false);
  assert.equal(isShippedSource('apps/web/e2e/lib/fixtures.ts'), false);
  for (const path of [
    'apps/web/features/connectors/data/connectors.ts',
    'apps/desktop/src-tauri/src/sys/commands/mcpb.rs',
    'apps/mobile/src/features/customize/DiscoverSection.tsx',
    'apps/extension/src/side_panel.ts',
    'apps/extension-vscode/src/features/settings/settingsWebviewContent.ts',
    'packages/ui/ui/src/settings-modal/ConnectorLogo.tsx',
  ]) {
    assert.equal(isShippedSource(path), true, path);
  }
});
