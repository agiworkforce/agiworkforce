#!/usr/bin/env node
// Builds or refreshes the E2B template the remote CI runner starts every lane
// from: Ubuntu 24.04, the repository's Node/pnpm/Rust pins, the template's
// Postgres and Chromium, and a clone of the public repository at main with its
// pnpm store warm. Building happens in E2B's cloud; this process only sends
// the recipe and streams the log.
import fs from 'node:fs';
import path from 'node:path';
import { Template } from 'e2b';
import {
  REPO_DIR,
  SANDBOX_CPUS,
  SANDBOX_HOME,
  SANDBOX_MEMORY_MB,
  TEMPLATE_APT_PACKAGES,
  TEMPLATE_NAME,
  TEMPLATE_STATE_FILE,
  cacheRoot,
  git,
  originHttpsUrl,
  readApiKey,
  repoRoot,
  toolchainPins,
} from './config.mjs';

export function templateRecipe({ repoUrl, mainSha, pins }) {
  const nodeDist = `https://nodejs.org/dist/latest-v${pins.nodeMajor}.x`;
  const userEnv = {
    COREPACK_ENABLE_DOWNLOAD_PROMPT: '0',
    CARGO_HOME: `${SANDBOX_HOME}/.cargo`,
    RUSTUP_HOME: `${SANDBOX_HOME}/.rustup`,
    PATH: `${SANDBOX_HOME}/.cargo/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin`,
  };
  return (
    Template()
      .fromUbuntuImage('24.04')
      .setUser('root')
      .runCmd(
        'apt-get update && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends ' +
          TEMPLATE_APT_PACKAGES.join(' ') +
          ' && rm -rf /var/lib/apt/lists/*',
      )
      // apt creates and enables the 16/main cluster; lanes start it themselves.
      .runCmd('pg_ctlcluster 16 main stop || true; update-rc.d postgresql disable || true')
      .runCmd(
        [
          'set -eu',
          `sums=$(curl -fsSL ${nodeDist}/SHASUMS256.txt)`,
          'file=$(printf "%s\\n" "$sums" | awk \'/linux-x64\\.tar\\.xz$/ {print $2}\')',
          `curl -fsSL -o "/tmp/$file" "${nodeDist}/$file"`,
          'printf "%s\\n" "$sums" | grep " $file\\$" | (cd /tmp && sha256sum -c -)',
          'tar -xJf "/tmp/$file" -C /usr/local --strip-components=1',
          'rm "/tmp/$file"',
          'corepack enable',
          'node --version',
        ].join(' && '),
      )
      .setEnvs(userEnv)
      .setUser('user')
      .runCmd(`corepack prepare pnpm@${pins.pnpm} --activate && pnpm --version`)
      .runCmd(
        `curl --proto '=https' --tlsv1.2 -fsSL https://sh.rustup.rs | sh -s -- -y --no-modify-path --profile minimal --default-toolchain ${pins.rust} --component clippy,rustfmt && cargo --version`,
      )
      // The clone command names main's commit, so a refresh misses the layer cache exactly when main moved.
      .runCmd(
        `git clone --quiet ${repoUrl} ${REPO_DIR} && cd ${REPO_DIR} && git checkout --quiet --detach ${mainSha}`,
      )
      .setWorkdir(REPO_DIR)
      .runCmd('pnpm install --frozen-lockfile')
      .setUser('root')
      .runCmd(
        `cd ${REPO_DIR} && pnpm exec playwright install-deps chromium && rm -rf /var/lib/apt/lists/*`,
      )
      .setUser('user')
      .runCmd('pnpm exec playwright install chromium')
      .runCmd(
        [
          `mkdir -p ${path.posix.dirname(TEMPLATE_STATE_FILE)}`,
          `lock=$(sha256sum pnpm-lock.yaml | cut -d' ' -f1)`,
          `printf '{"commit":"%s","lockfileSha256":"%s","builtAt":"%s"}\\n' "$(git rev-parse HEAD)" "$lock" "$(date -u +%FT%TZ)" > ${TEMPLATE_STATE_FILE}`,
          'rm -rf .turbo node_modules/.cache',
          'df -h / && du -sh ' +
            `${REPO_DIR}/.git ${SANDBOX_HOME}/.local/share/pnpm ${SANDBOX_HOME}/.cache/ms-playwright ${SANDBOX_HOME}/.rustup 2>/dev/null || true`,
        ].join(' && '),
      )
  );
}

async function main() {
  const apiKey = readApiKey();
  if (!apiKey) {
    console.error("No E2B key: set E2B_API_KEY in the main checkout's .env.local.");
    process.exit(2);
  }
  const root = repoRoot();
  const repoUrl = originHttpsUrl(root);
  const mainSha = git(['ls-remote', repoUrl, 'refs/heads/main']).split(/\s/)[0];
  if (!/^[0-9a-f]{40}$/.test(mainSha)) throw new Error(`Could not resolve main on ${repoUrl}`);
  git(['fetch', '--quiet', 'origin', 'main'], { cwd: root });
  const pins = toolchainPins((file) => git(['show', `${mainSha}:${file}`], { cwd: root }));
  const logDir = cacheRoot();
  fs.mkdirSync(logDir, { recursive: true });
  const logFile = path.join(logDir, 'template-build.log');
  const log = fs.createWriteStream(logFile);
  console.log(
    `Building ${TEMPLATE_NAME} from ${repoUrl} at ${mainSha.slice(0, 12)} (node ${pins.nodeMajor}, pnpm ${pins.pnpm}, rust ${pins.rust}); log: ${logFile}`,
  );
  const started = Date.now();
  const info = await Template.build(templateRecipe({ repoUrl, mainSha, pins }), TEMPLATE_NAME, {
    apiKey,
    cpuCount: SANDBOX_CPUS,
    memoryMB: SANDBOX_MEMORY_MB,
    skipCache: process.argv.includes('--no-cache'),
    onBuildLogs: (entry) => {
      const line = String(entry?.message ?? entry);
      log.write(`${line}\n`);
      if (!process.argv.includes('--quiet')) console.log(line);
    },
  });
  log.end();
  console.log(
    `Built ${TEMPLATE_NAME} in ${Math.round((Date.now() - started) / 60000)} min: ${JSON.stringify({ templateId: info?.templateId, buildId: info?.buildId })}`,
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  });
}
