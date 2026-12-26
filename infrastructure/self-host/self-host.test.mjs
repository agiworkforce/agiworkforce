import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';

import { parse } from 'yaml';

import { createBackups, planKept } from './backup-store.mjs';
import { pruneWorkflows } from './prune-workflows.mjs';
import { databaseVariables, readSettings, renderSettings } from './settings.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const REPO = path.join(HERE, '../..');
// The Mac still ships bash 3.2; the machine has a current one.
const MAC_SHELL = process.env.AGI_MAC_RUNNER_TEST_SHELL || 'bash';
// db.sh runs only inside the postgres container, so it may use what bash 3.2 cannot parse.
const CONTAINER_SCRIPTS = ['db.sh'];
const CURRENT_BASH =
  Number(spawnSync('bash', ['-c', 'echo "${BASH_VERSINFO[0]}"'], { encoding: 'utf8' }).stdout) >= 4;
const OLD = 'a'.repeat(40);
const NEW = 'b'.repeat(40);
const HOST = 'product.example';
const compose = parse(readFileSync(path.join(HERE, 'compose.yaml'), 'utf8'), { merge: true });

function scratch(t) {
  const root = mkdtempSync(path.join(tmpdir(), 'agi-self-host-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function stubs(root) {
  const bin = path.join(root, 'bin');
  const log = path.join(root, 'calls.log');
  mkdirSync(bin, { recursive: true });
  return {
    bin,
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8') : ''),
    stub(name, body = '') {
      const file = path.join(bin, name);
      writeFileSync(file, `#!/bin/bash\necho "${name} $*" >>"${log}"\n${body}\n`);
      chmodSync(file, 0o755);
    },
  };
}

/** A machine with a live version, where docker and the app are stand-ins. */
function machine(t, { well = [OLD, NEW], ledger, live = OLD } = {}) {
  const root = scratch(t);
  const { bin, calls, stub } = stubs(root);
  const [etc, opt, state] = ['etc', 'opt', 'var'].map((name) => path.join(root, name));
  for (const directory of [`${etc}/secrets`, `${opt}/releases`, `${state}/work`])
    mkdirSync(directory, { recursive: true });
  const migration = 'select 1;\n';
  const digest = createHash('sha256').update(migration).digest('hex');
  for (const commit of [OLD, NEW]) {
    const release = path.join(opt, 'releases', commit);
    mkdirSync(path.join(release, 'infrastructure'), { recursive: true });
    cpSync(HERE, path.join(release, 'infrastructure/self-host'), { recursive: true });
    mkdirSync(path.join(release, 'apps/web/db/neon'), { recursive: true });
    writeFileSync(path.join(release, 'apps/web/db/neon/0001_first.sql'), migration);
  }
  if (live) symlinkSync(path.join(opt, 'releases', live), path.join(opt, 'current'));
  writeFileSync(path.join(etc, 'host.env'), `AGI_PUBLIC_HOST=${HOST}\nAGI_REGION=test\n`);
  writeFileSync(path.join(etc, 'web.imported.env'), "CLERK_SECRET_KEY='k'\nPAID='a$b c'\n");
  for (const name of ['app-password', 'redis-password'])
    writeFileSync(path.join(etc, 'secrets', name), 'p'.repeat(64));
  const running = path.join(root, 'running');
  writeFileSync(running, live ?? '');
  stub(
    'docker',
    [
      'case "$*" in',
      `  *"agi-db ledger"*) printf '%s\\n' "${ledger ?? `0001_first.sql ${digest}`}" ;;`,
      `  *" up "*) sed -n 's/^AGI_RELEASE_SHA=//p' "${etc}/compose.env" >"${running}" ;;`,
      'esac',
    ].join('\n'),
  );
  stub('chown');
  stub('systemctl');
  stub('install', 'exit 0');
  if (!['/usr/bin', '/bin'].some((directory) => existsSync(`${directory}/sha256sum`)))
    writeFileSync(path.join(bin, 'sha256sum'), '#!/bin/bash\nexec shasum -a 256 "$@"\n', {
      mode: 0o755,
    });
  stub(
    'curl',
    [
      'while [ $# -gt 0 ]; do [ "$1" = -o ] && out="$2"; last="$1"; shift; done',
      `commit=$(cat "${running}")`,
      'printf \'{"sha":"%s"}\' "$commit" >"$out"',
      `case " ${well.join(' ')} " in *" $commit "*) printf 200 ;; *) case "$last" in */api/health) printf 503 ;; *) printf 200 ;; esac ;; esac`,
    ].join('\n'),
  );
  return {
    etc,
    state,
    calls,
    live: () => path.basename(readlinkSync(path.join(opt, 'current'))),
    run: (...args) =>
      spawnSync('bash', [path.join(HERE, 'host.sh'), ...args], {
        encoding: 'utf8',
        env: { PATH: `${bin}:/usr/bin:/bin`, AGI_ETC: etc, AGI_OPT: opt, AGI_VAR: state },
      }),
    send: (input, ...args) =>
      spawnSync('bash', [path.join(HERE, 'host.sh'), ...args], {
        encoding: 'utf8',
        input,
        env: { PATH: `${bin}:/usr/bin:/bin`, AGI_ETC: etc, AGI_OPT: opt, AGI_VAR: state },
      }),
  };
}

test('a version that is well goes live', (t) => {
  const host = machine(t);
  const result = host.run('activate', NEW);
  assert.equal(result.status, 0, result.stderr + result.stdout);
  assert.match(result.stdout, /bbbbbbbbb is live and well/);
  assert.equal(host.live(), NEW);
});

test('a version that is not well is replaced by the one before, without help', (t) => {
  const host = machine(t, { well: [OLD] });
  const result = host.run('activate', NEW);
  assert.equal(result.status, 1);
  assert.match(result.stdout, /\/api\/health answered 503/);
  assert.match(result.stderr, /bbbbbbbbb was not well, so aaaaaaaaa runs again/);
  assert.equal(host.live(), OLD);
  assert.match(readFileSync(path.join(host.etc, 'compose.env'), 'utf8'), new RegExp(OLD));
});

test('a version whose migrations are missing or changed never starts', (t) => {
  for (const ledger of ['', `0001_first.sql ${'0'.repeat(64)}`]) {
    const host = machine(t, { ledger });
    const result = host.run('activate', NEW);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /0001_first\.sql[\s\S]*old version still runs/);
    assert.doesNotMatch(host.calls(), / up /);
    assert.equal(host.live(), OLD);
  }
});

test('only a full commit is accepted, and only one whose files are here', (t) => {
  const host = machine(t);
  assert.match(host.run('activate', 'main').stderr, /not a full commit/);
  assert.match(host.run('activate', 'c'.repeat(40)).stderr, /files of ccccccccc are not here/);
});

test('the machine adds its own addresses to the settings and prints no secret', (t) => {
  const host = machine(t);
  const result = host.send(
    "CLERK_SECRET_KEY='sk'\nCRON_SECRET='" + 'c'.repeat(40) + "'\n",
    'secret',
    'web',
  );
  assert.equal(result.status, 0, result.stderr);
  const settings = readFileSync(path.join(host.etc, 'web.env'), 'utf8');
  assert.match(
    settings,
    /^AGI_DATABASE_URL='postgresql:\/\/agi_app:p{64}@postgres:5432\/agiworkforce\?sslmode=verify-full&/m,
  );
  assert.match(settings, /^AGI_KV_REDIS_URL='redis:\/\/:p{64}@redis:6379'$/m);
  assert.equal(settings.match(/^CRON_SECRET=/gm).length, 1);
  assert.equal(readFileSync(path.join(host.etc, 'secrets/cron-secret'), 'utf8'), 'c'.repeat(40));
  for (const name of ['web.env', 'web.imported.env', 'secrets/cron-secret'])
    assert.equal(statSync(path.join(host.etc, name)).mode & 0o077, 0, name);
  assert.doesNotMatch(result.stdout + result.stderr + host.calls(), /p{64}|c{40}/);
  assert.match(host.send('A=b\n', 'secret', 'web').stderr, /not in the form/);
  assert.match(host.send("A='b'\n", 'secret', 'web').stderr, /no CLERK_SECRET_KEY/);
  assert.match(host.send('A=$(reboot)\n', 'settings').stderr, /does not accept/);
});

test('the relay and the scanner get the same secrets as the app, and only when they are on', (t) => {
  const host = machine(t);
  const settings =
    "CLERK_SECRET_KEY='sk'\nALLOWED_ORIGINS='https://a,tauri://localhost'\nSIGNALING_HTTP_URL='https://old'\nUPLOAD_SCAN_REQUIRED='false'\n";
  const read = (name) => readFileSync(path.join(host.etc, name), 'utf8');
  assert.equal(host.send(settings, 'secret', 'web').status, 0);
  assert.equal(read('relay.env') + read('scanner.env'), '');
  assert.match(read('web.env'), /^UPLOAD_SCAN_REQUIRED='false'$/m);

  writeFileSync(
    path.join(host.etc, 'host.env'),
    `AGI_PUBLIC_HOST=${HOST}\nAGI_RELAY_HOST=relay.${HOST}\nAGI_SCANNER=on\n`,
  );
  assert.equal(host.send(settings, 'secret', 'web').status, 0);
  const value = (name, key) => new RegExp(`^${key}='(.*)'$`, 'm').exec(read(name))[1];
  const relaySecret = value('web.env', 'SIGNALING_INTERNAL_SECRET');
  assert.match(relaySecret, /^[0-9a-f]{64}$/);
  assert.equal(value('relay.env', 'SIGNALING_INTERNAL_SECRET'), relaySecret);
  assert.equal(
    value('scanner.env', 'UPLOAD_SCAN_WEBHOOK_TOKEN'),
    value('web.env', 'UPLOAD_SCAN_WEBHOOK_TOKEN'),
  );
  assert.equal(value('web.env', 'SIGNALING_HTTP_URL'), `https://relay.${HOST}`);
  assert.equal(value('relay.env', 'SIGNALING_STANDING_URL'), `https://${HOST}/api/pair/standing`);
  assert.equal(value('relay.env', 'ALLOWED_ORIGINS'), 'https://a,tauri://localhost');
  assert.equal(value('web.env', 'UPLOAD_SCAN_REQUIRED'), 'true');
  assert.equal(read('web.env').match(/^SIGNALING_HTTP_URL=/gm).length, 1);
});

test('memory shares fit the machine they are for', () => {
  const share = (total) =>
    spawnSync(
      'bash',
      ['-c', 'source "$1"; share_memory "$2"', 'test', path.join(HERE, 'host.sh'), String(total)],
      {
        encoding: 'utf8',
      },
    );
  assert.equal(share(2000).status, 1);
  const megabytes = (text) => (text.endsWith('GB') ? parseInt(text) * 1024 : parseInt(text));
  for (const total of [3800, 5900, 7900, 15900]) {
    const [web, heap, database, shared] = share(total).stdout.trim().split(' ').map(megabytes);
    // The gateway, the scheduler, Redis, the tunnel and the system need the rest.
    assert.ok(web + database + 800 <= total, `${total}`);
    assert.ok(heap < web && shared < database, `${total}`);
  }
});

test('nothing of the product listens outside the machine', () => {
  const published = Object.entries(compose.services).flatMap(([name, service]) =>
    (service.ports ?? []).map((port) => [name, port]),
  );
  assert.deepEqual(published, [['gateway', '127.0.0.1:8080:8080']]);
  assert.equal(compose.networks.inner.internal, true);
  for (const name of ['postgres', 'redis', 'scheduler'])
    assert.deepEqual(compose.services[name].networks, ['inner'], name);
  for (const [name, service] of Object.entries(compose.services)) {
    assert.ok(service.mem_limit, name);
    assert.deepEqual(service.security_opt, ['no-new-privileges:true'], name);
    if (!service.image.startsWith('agi-'))
      assert.match(service.image, /@sha256:[0-9a-f]{64}$/, name);
  }
});

test('docker reads the definition, and every setting unchanged', { skip: !hasCompose() }, (t) => {
  const root = scratch(t);
  const awkward = { PLAIN: 'x', DOLLAR: 'a$b${C}$$', QUOTE: 'say "hi" # no', SLASH: 'a\\nb' };
  writeFileSync(path.join(root, 'web.env'), renderSettings(awkward));
  for (const name of ['relay.env', 'scanner.env']) writeFileSync(path.join(root, name), "A='b'\n");
  const definition = path.join(root, 'compose.yaml');
  writeFileSync(
    definition,
    readFileSync(path.join(HERE, 'compose.yaml'), 'utf8').replaceAll('/etc/agi-host', root),
  );
  const names =
    'AGI_WEB_HEAP_MB AGI_WEB_MEMORY AGI_DATABASE_MEMORY AGI_DATABASE_SHARED_BUFFERS AGI_DATABASE_CACHE';
  writeFileSync(
    path.join(root, 'compose.env'),
    `AGI_PUBLIC_HOST=${HOST}\nAGI_EXTRA_HOSTS=www.${HOST} api.${HOST}\nAGI_REGION=test\nAGI_RELEASE_SHA=${NEW}\n` +
      names
        .split(' ')
        .map((name) => `${name}=1500m\n`)
        .join(''),
  );
  const result = spawnSync(
    'docker',
    'compose --profile core --profile relay --profile scanner --env-file'
      .split(' ')
      .concat(path.join(root, 'compose.env'), '-f', definition, 'config', '--format', 'json'),
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr);
  const { services } = JSON.parse(result.stdout);
  for (const [name, value] of Object.entries(awkward))
    // compose escapes a dollar sign when it prints its own definition.
    assert.equal(services.web.environment[name].replaceAll('$$', '$'), value, name);
  assert.equal(services.gateway.environment.AGI_HOSTS, `${HOST} www.${HOST} api.${HOST}`);
  assert.equal(services.web.environment.HOSTNAME, HOST);
  assert.equal(services.web.environment.AGI_DEPLOY_ENV, 'production');
});
function hasCompose() {
  return spawnSync('docker', ['compose', 'version']).status === 0;
}

test('the settings of the old platform stay behind and the rest is named, never shown', () => {
  const { values, report } = readSettings(
    'VERCEL_ENV="production"\nVERCEL_GATEWAY_API_KEY="v"\nKV_REST_API_URL="u"\nDATABASE_URL="d"\n' +
      'CLERK_SECRET_KEY="sk"\nHIDDEN=""\nPEM="a\\nb"\nEND=x\\\nNEXT_PUBLIC_APP_URL="https://x"\n',
  );
  assert.deepEqual(values, {
    VERCEL_GATEWAY_API_KEY: 'v',
    CLERK_SECRET_KEY: 'sk',
    NEXT_PUBLIC_APP_URL: 'https://x',
  });
  assert.deepEqual(report.empty, ['HIDDEN']);
  assert.deepEqual(report.unusable.sort(), ['END', 'PEM']);
  assert.deepEqual(report.leftBehind.sort(), ['DATABASE_URL', 'KV_REST_API_URL', 'VERCEL_ENV']);
  const address = databaseVariables(
    'postgresql://u:p%40@ep-a-pooler.eu.neon.tech/db?sslmode=require',
  );
  assert.match(address, /^PGHOST='ep-a\.eu\.neon\.tech'$/m);
  assert.match(address, /^PGPASSWORD='p@'$/m);
});

test('the settings are refused until they say whether people can pay', (t) => {
  const file = path.join(scratch(t), 'production.env');
  const take = (checkout) => {
    writeFileSync(file, `CLERK_SECRET_KEY="sk-hidden"\n${checkout}`);
    return spawnSync(process.execPath, [path.join(HERE, 'settings.mjs'), 'web', file], {
      encoding: 'utf8',
    });
  };

  for (const missing of ['', 'STRIPE_CHECKOUT_ENABLED=""\n', 'STRIPE_CHECKOUT_ENABLED="  "\n']) {
    const refused = take(missing);
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout, '');
    assert.match(refused.stderr, /STRIPE_CHECKOUT_ENABLED/);
    assert.doesNotMatch(refused.stderr, /sk-hidden/);
  }
  const taken = take('STRIPE_CHECKOUT_ENABLED="false"\n');
  assert.equal(taken.status, 0);
  assert.match(taken.stdout, /^STRIPE_CHECKOUT_ENABLED='false'$/m);
});

test('backups keep a week of days and a month of weeks inside the limit', () => {
  const day = (index, size = 10) => ({
    name: `d${index}`,
    at: new Date(Date.parse('2027-03-31T02:35:00Z') - index * 86_400_000).toISOString(),
    size,
  });
  const { kept, dropped } = planKept(
    Array.from({ length: 40 }, (_, index) => day(index)),
    1000,
  );
  assert.equal(kept.length + dropped.length, 40);
  assert.deepEqual(
    kept.slice(0, 7).map((backup) => backup.name),
    ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6'],
  );
  assert.ok(kept.length >= 9 && kept.length <= 10);
  assert.equal(planKept([day(0, 400), day(1, 400), day(2, 400)], 1000).kept.length, 2);
  assert.throws(() => planKept([day(0, 2000)], 1000), /larger than/);
});

test('a backup is compared with what the store gives back, and the newest one is found', async () => {
  const objects = new Map();
  let damage = false;
  const store = {
    get: async (key) =>
      objects.has(key)
        ? {
            body: damage && key.startsWith('backups/') ? Buffer.from('x') : objects.get(key),
            etag: 'e',
          }
        : null,
    put: async (key, body) => (objects.set(key, Buffer.from(body)), true),
    list: async (prefix) => ({
      objects: [...objects]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, body]) => ({ key, size: body.length })),
      complete: true,
    }),
    delete: async (key) => objects.delete(key),
  };
  let time = Date.parse('2027-01-01T02:35:00Z');
  const backups = createBackups({ store, maxBytes: 1000, now: () => new Date(time) });
  await backups.put(Buffer.from('first'));
  time += 86_400_000;
  const { entry } = await backups.put(Buffer.from('second'));
  assert.equal((await backups.get()).bytes.toString(), 'second');
  assert.equal((await backups.list()).length, 2);
  damage = true;
  await assert.rejects(() => backups.get(entry.name), /missing or damaged/);
  time += 86_400_000;
  await assert.rejects(() => backups.put(Buffer.from('third')), /reads back different/);
  assert.equal((await createBackups({ store, maxBytes: 1000 }).list()).length, 2);
  // The damaged upload is not the newest backup, and the next good night clears it away.
  damage = false;
  assert.equal((await backups.get()).bytes.toString(), 'second');
  time += 86_400_000;
  await backups.put(Buffer.from('fourth'));
  assert.equal([...objects.keys()].filter((key) => key.startsWith('backups/')).length, 3);
});

test('only workflow runs that ended over a week ago are removed, with all their files', (t) => {
  const folder = scratch(t);
  const now = Date.parse('2027-02-01T00:00:00Z');
  const run = (id, status, daysAgo) => {
    const files = {
      [`runs/${id}.json`]: { runId: id, status, completedAt: new Date(now - daysAgo * 86_400_000) },
      [`events/${id}-evnt_1.json`]: {},
      [`steps/${id}-step_1.json`]: {},
      [`hooks/hook_${id}.json`]: { runId: id },
      [`streams/runs/${id}.json`]: { streams: [`strm_${id}`] },
      [`streams/chunks/strm_${id}-chnk_1.bin`]: {},
    };
    for (const [name, content] of Object.entries(files)) {
      mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
      writeFileSync(path.join(folder, name), JSON.stringify(content));
    }
  };
  run('wrun_OLD', 'completed', 8);
  run('wrun_FRESH', 'completed', 6);
  run('wrun_SLEEPING', 'running', 40);
  assert.equal(pruneWorkflows(folder, now), 1);
  const left = readdirSync(folder, { recursive: true }).filter((name) => /\.\w+$/.test(name));
  assert.equal(left.length, 12);
  assert.ok(!left.some((name) => name.includes('wrun_OLD')));
});

/** The founder's Mac: ssh, the keychain and git are stand-ins. */
function mac(
  t,
  {
    answers = {},
    settings = `AGI_HOME=server\nAGI_SSH=root@192.0.2.1\nAGI_PUBLIC_HOST=${HOST}\n`,
  } = {},
) {
  const root = scratch(t);
  const { bin, calls, stub } = stubs(root);
  const home = path.join(root, 'home');
  mkdirSync(path.join(home, '.agi-live'), { recursive: true });
  if (settings) writeFileSync(path.join(home, '.agi-live/live.env'), settings);
  stub('uname', 'echo Darwin');
  stub('sysctl', 'echo $((64 * 1073741824))');
  stub('launchctl', 'exit 1');
  stub('security', 'echo AGE-SECRET-KEY-1TEST');
  stub('ssh', `cat >/dev/null; ${answers.ssh ?? ''}`);
  stub('cloudflared');
  stub('curl', answers.curl ?? 'printf ""');
  return {
    calls,
    run: (...args) =>
      spawnSync(MAC_SHELL, [path.join(HERE, 'live.sh'), ...args], {
        encoding: 'utf8',
        input: '',
        env: { PATH: `${bin}:/usr/bin:/bin`, HOME: home, GIT_CONFIG_GLOBAL: '/dev/null' },
      }),
  };
}

const honest = 'printf "address=203.0.113.9 country=IN region=TG"';

test('check looks, reaches the machine over SSH and changes nothing', (t) => {
  const studio = mac(t, { answers: { ssh: 'echo "The product: well"', curl: honest } });
  const result = studio.run('check');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Home: the server root@192\.0\.2\.1/);
  assert.match(result.stdout, /forged headers are ignored/);
  assert.match(
    studio.calls(),
    /ssh .*root@192\.0\.2\.1 sudo -n \/usr\/local\/sbin\/agi-host status/,
  );
  assert.match(mac(t, { settings: '' }).run('check').stdout, /Nothing is prepared yet/);
});

test('check refuses an address that believes a forged header, or knows no country', (t) => {
  const believes =
    'case "$*" in *KP*) printf "address=203.0.113.9 country=KP region=43" ;; *) printf "address=203.0.113.9 country=IN region=TG" ;; esac';
  const lied = mac(t, { answers: { curl: believes } }).run('check');
  assert.equal(lied.status, 1);
  assert.match(lied.stderr, /Do not go live/);
  for (const answer of [
    'address=203.0.113.9 country= region=',
    'address=203.0.113.9 country=IN region=',
  ])
    assert.match(
      mac(t, { answers: { curl: `printf "${answer}"` } }).run('check').stderr,
      /Add visitor location headers/,
    );
});

test('the backup key travels on standard input only', (t) => {
  const studio = mac(t);
  const result = studio.run('test-backup');
  assert.equal(result.status, 0, result.stderr);
  assert.match(studio.calls(), /agi-host restore-test/);
  assert.doesNotMatch(studio.calls() + result.stdout, /AGE-SECRET-KEY/);
});

test('nothing strange reaches the machine as a command', (t) => {
  const studio = mac(t);
  assert.match(studio.run('logs', 'web; reboot').stderr, /not allowed/);
  assert.match(studio.run('update', 'no-such-version').stderr, /I do not know the version/);
  assert.doesNotMatch(studio.calls(), /^ssh/m);
  assert.equal(studio.run('dance').status, 2);
});

test('the server port only closes after SSH worked through the tunnel, behind a login', (t) => {
  const settings = `AGI_HOME=server\nAGI_SSH=root@192.0.2.1\nAGI_SSH_TUNNEL_HOST=ssh.${HOST}\nAGI_PUBLIC_HOST=${HOST}\n`;
  const attempt = (curl, ssh = '') => {
    const studio = mac(t, { settings, answers: { curl, ssh } });
    return { ...studio.run('lock'), calls: studio.calls() };
  };
  const unprotected = attempt('printf 200');
  assert.match(unprotected.stderr, /not behind a Cloudflare Access login/);
  const unreachable = attempt('printf 302', 'exit 255');
  assert.match(unreachable.stderr, /the port stays open/);
  for (const { calls } of [unprotected, unreachable]) assert.doesNotMatch(calls, /agi-host lock/);
  const ready = attempt('printf 302');
  assert.equal(ready.status, 0, ready.stderr);
  assert.match(
    ready.calls,
    /cloudflared access ssh --hostname %h root@ssh\.product\.example .*agi-host lock/,
  );
});

test('everything written for the machine and the Mac parses', () => {
  const generate = (shell, file, name) =>
    spawnSync(shell, ['-c', `source "$1"; ${name}`, 'test', path.join(HERE, file)], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH, HOME: '/nonexistent' },
    }).stdout;
  assert.equal(
    spawnSync('bash', ['-n'], { input: generate('bash', 'host.sh', 'fence') }).status,
    0,
  );
  assert.match(
    generate('bash', 'host.sh', 'tunnel_unit'),
    /--token-file \$\{CREDENTIALS_DIRECTORY\}\/token/,
  );
  const definition = parse(generate(MAC_SHELL, 'live.sh', 'live_vm'));
  assert.deepEqual(definition.mounts, []);
  assert.equal(definition.networkOpts.hostLoopback, false);
  assert.equal(definition.memory, '8GiB');
  assert.equal(definition.user.name, 'agi');
  assert.ok(definition.portForwards.every((rule) => rule.ignore === true));
  const plist = spawnSync(
    'python3',
    ['-I', '-c', 'import plistlib, sys; plistlib.loads(sys.stdin.buffer.read())'],
    { input: generate(MAC_SHELL, 'live.sh', 'live_daemon') },
  );
  assert.equal(plist.status, 0);
  const scripts = readdirSync(HERE).filter((name) => name.endsWith('.sh'));
  for (const file of scripts.filter((name) => CURRENT_BASH || !CONTAINER_SCRIPTS.includes(name)))
    assert.equal(spawnSync('bash', ['-n', path.join(HERE, file)]).status, 0, file);
  assert.ok(existsSync(path.join(REPO, 'vercel.json')));
});

test('no script stops reading a pipe early, which would fail by chance on a busy machine', () => {
  for (const name of ['host.sh', 'live.sh', 'db.sh']) {
    const script = readFileSync(new URL(name, import.meta.url), 'utf8');
    assert.match(script, /pipefail/);
    // A shell's own printf has written its one short text before anybody can stop reading.
    const early = script
      .split('\n')
      .filter((line) => /\|\s*(?:head\b|grep\s+-\w*[qm])/.test(line) && !/\bprintf\b/.test(line));
    assert.deepEqual(early, [], name);
  }
});
