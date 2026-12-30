import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const builderConfig = readFileSync(resolve(process.cwd(), 'electron-builder.yml'), 'utf8');
const script = (name: string) =>
  readFileSync(resolve(process.cwd(), '../../scripts/release', name), 'utf8');

describe('Electron cloud release source guards', () => {
  it('registers the packaged cloud deep-link protocol', () => {
    expect(builderConfig).toMatch(/protocols:[\s\S]*schemes:[\s\S]*agiworkforce-cloud/);
  });

  it('ships signed DMGs and the zip archives the cloud update feed serves', () => {
    expect(builderConfig).not.toMatch(/api\/releases\/electron\/mac/);
    expect(builderConfig).toMatch(/- target: dmg\n\s+arch: \[arm64, x64\]/);
    expect(builderConfig).toMatch(/- target: zip\n\s+arch: \[arm64, x64\]/);
    expect(builderConfig).not.toMatch(/^publish:/m);
    expect(script('verify-desktop-mac-release.sh')).toMatch(
      /shasum -a 256 \.\/\*\.dmg \.\/\*\.zip .*> SHA256SUMS/,
    );
  });

  it('publishes only the tagged commit that main already holds', () => {
    const publish = script('publish-desktop-mac-local.sh');
    expect(publish).toMatch(/require_released_commit "\$tag"[\s\S]*--tag "\$tag" --from/);
    expect(script('lib/mac-release.sh')).toMatch(
      /refs\/tags\/\$\{tag\}\^\{commit\}[\s\S]*merge-base --is-ancestor "\$commit" FETCH_HEAD/,
    );
  });
});
