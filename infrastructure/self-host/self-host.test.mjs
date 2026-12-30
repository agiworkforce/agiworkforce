import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFile, spawnSync } from 'node:child_process';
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
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';
import { promisify } from 'node:util';

import { parse } from 'yaml';

import { createBackups, madeAgo, planKept } from './backup-store.mjs';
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
  chmodSync(bin, 0o755);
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
function machine(
  t,
  {
    well = [OLD, NEW],
    ledger,
    live = OLD,
    publicSettings = '',
    unread = '',
    used = 30,
    database = '',
    broken,
    complaint = '',
    ranWell = true,
  } = {},
) {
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
  if (live && ranWell) writeFileSync(path.join(state, 'was-well'), '');
  writeFileSync(path.join(etc, 'host.env'), `AGI_PUBLIC_HOST=${HOST}\nAGI_REGION=test\n`);
  writeFileSync(path.join(etc, 'web.imported.env'), "CLERK_SECRET_KEY='k'\nPAID='a$b c'\n");
  for (const name of ['app-password', 'redis-password'])
    writeFileSync(path.join(etc, 'secrets', name), 'p'.repeat(64));
  const running = path.join(root, 'running');
  writeFileSync(running, live ?? '');
  const health = path.join(root, 'health');
  writeFileSync(health, 'true healthy');
  stub('df', `echo header; echo "/dev/x 102400000 1 $((${100 - used} * 1024000)) ${used}% /"`);
  stub(
    'docker',
    [
      'case "$*" in',
      '  *"ps --all --quiet"*service=web*) echo falling ;;',
      '  *"ps --all --quiet"*service=relay*) echo steady ;;',
      '  "inspect -f"*State.Status*falling) echo "restarting unhealthy" ;;',
      '  "inspect -f"*State.Status*steady) echo "running healthy" ;;',
      `  "inspect -f"*Health*) cat "${health}" ;;`,
      `  *pg_database_size*) echo "${database}" ;;`,
      `  *" logs "*" --since "*) echo '${complaint}' ;;`,
      `  *" psql "*) grep -h "ROLE agi_relay" >>"${root}/roles" || true ;;`,
      `  *"agi-db ledger"*) ${unread ? `echo '${unread}' >&2; exit 1;` : ''} printf '%s\\n' "${ledger ?? `0001_first.sql ${digest}`}" ;;`,
      `  *" ps --status running"*) [ ! -s "${running}" ] || echo web ;;`,
      `  *"image inspect -f"*) echo "${publicSettings}" ;;`,
      `  *" up "*) sed -n 's/^AGI_RELEASE_SHA=//p' "${etc}/compose.env" >"${running}" ;;`,
      'esac',
    ].join('\n'),
  );
  stub('chown');
  stub('systemctl');
  stub('install', 'case "$*" in *agi-host.part) cp "${@: -2:1}" "${@: -1}" ;; esac');
  stub('sync');
  // The script runs on a Linux server. On a developer's Mac these are missing.
  if (process.platform === 'darwin') {
    stub('flock');
    stub('awk', 'case "$*" in */proc/meminfo) echo 16000 ;; *) exec /usr/bin/awk "$@" ;; esac');
  }
  if (!['/usr/bin', '/bin'].some((directory) => existsSync(`${directory}/sha256sum`)))
    writeFileSync(path.join(bin, 'sha256sum'), '#!/bin/bash\nexec shasum -a 256 "$@"\n', {
      mode: 0o755,
    });
  stub(
    'curl',
    [
      'case "$*" in *alarm.example/wrong*) exit 22 ;; *alarm.example*) exit 0 ;; esac',
      'while [ $# -gt 0 ]; do [ "$1" = -o ] && out="$2"; last="$1"; shift; done',
      `commit=$(cat "${running}")`,
      'printf \'{"sha":"%s"}\' "$commit" >"$out"',
      ...(broken ? [`! grep -qx "${broken}" "${etc}/web.env" || { printf 503; exit; }`] : []),
      `case " ${well.join(' ')} " in *" $commit "*) printf 200 ;; *) case "$last" in */api/health) printf 503 ;; *) printf 200 ;; esac ;; esac`,
    ].join('\n'),
  );
  return {
    etc,
    opt,
    state,
    calls,
    roles: () => readFileSync(path.join(root, 'roles'), 'utf8'),
    health: (text) => writeFileSync(health, text),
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

test('a program that keeps falling over is out of the way before the next one starts', (t) => {
  const host = machine(t);
  assert.equal(host.run('activate', NEW).status, 0);
  const calls = host.calls();
  assert.match(calls, /^docker rm --force falling$/m);
  assert.doesNotMatch(calls, /rm --force steady|rm --force .*(postgres|redis)/);
  assert.ok(calls.indexOf('rm --force falling') < calls.indexOf(' up --detach'));
});

test('a new version is on the disk before the machine counts on it', (t) => {
  const host = machine(t);
  assert.equal(host.run('activate', NEW).status, 0);
  assert.equal(
    readFileSync(path.join(host.opt, 'agi-host'), 'utf8'),
    readFileSync(path.join(HERE, 'host.sh'), 'utf8'),
  );
  assert.match(host.calls(), /install -m 755 .*agi-host\.part\nsync /);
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

test('the database is called empty when it is, and any other fault is shown', (t) => {
  const missing = 'ERROR:  relation "public.schema_migrations" does not exist';
  for (const live of [null, OLD]) {
    const empty = machine(t, { live, unread: missing }).run('activate', NEW);
    assert.equal(empty.status, 1);
    assert.match(empty.stderr, /the database is empty/);
    const refused = 'exec: "agi-db": permission denied';
    const other = machine(t, { live, unread: refused }).run('activate', NEW);
    assert.equal(other.status, 1);
    assert.doesNotMatch(other.stderr, /database is empty/);
    assert.ok(other.stderr.includes(refused));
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
  // The relay talks to the internet, so its login opens one table and not the app's database.
  const login = /^postgresql:\/\/agi_relay:([0-9a-f]{64})@postgres:5432\/agiworkforce\?/.exec(
    value('relay.env', 'NEON_DATABASE_URL'),
  );
  assert.ok(login);
  assert.doesNotMatch(read('relay.env'), /p{64}/);
  assert.equal(host.run('activate', NEW).status, 0);
  assert.match(host.roles(), new RegExp(`ALTER ROLE agi_relay LOGIN .*'${login[1]}'`));
  assert.ok(!host.calls().includes(login[1]));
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

test('the scheduled jobs wait until somebody says that this is the live home', (t) => {
  const host = machine(t);
  mkdirSync(path.join(host.state, 'schedule'));
  const on = path.join(host.state, 'schedule/on');
  const first = host.run('activate', NEW);
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /scheduled jobs wait .*live\.sh start-jobs/);
  assert.ok(!existsSync(on));
  assert.match(host.run('status').stdout, /Scheduled jobs: waiting/);

  assert.equal(host.run('start-jobs').status, 0);
  assert.ok(existsSync(on));
  assert.match(host.run('status').stdout, /Scheduled jobs: on/);
  assert.doesNotMatch(host.run('activate', NEW).stdout, /scheduled jobs wait/);

  // The data here is the newest there is now, so the old home's may not replace it.
  const again = host.send("PGHOST='old'\n", 'take-over');
  assert.equal(again.status, 1);
  assert.match(again.stderr, /this is the live home.*Nothing was changed/);
  assert.doesNotMatch(host.calls(), /agi-db dump|RENAME|stop web/);
  // Going back is the other direction: the other home's jobs take over.
  assert.equal(host.send("PGHOST='old'\n", 'hand-back').status, 0);
  assert.ok(!existsSync(on));

  assert.deepEqual(
    [compose.services.scheduler.environment.AGI_SCHEDULER_SWITCH].concat(
      compose.services.scheduler.volumes.filter((volume) => volume.endsWith(':/state')),
    ),
    ['/state/on', '/var/lib/agi-host/schedule:/state'],
  );
});

test('a new schedule password reaches the jobs as well as the app', (t) => {
  const host = machine(t);
  // The scheduler reads the password once and its file is replaced, so only a new one gets it: Docker
  // makes that when the definition changed.
  assert.match(compose.services.scheduler.labels['agi.cron-secret'], /^\$\{AGI_CRON_SECRET_MARK\b/);
  const mark = () =>
    /^AGI_CRON_SECRET_MARK=(.+)$/m.exec(
      readFileSync(path.join(host.etc, 'compose.env'), 'utf8'),
    )?.[1];
  const change = (name, value) => {
    assert.equal(host.send(`${name}='${value}'\n`, 'secret', 'setting').status, 0);
    assert.equal(host.run('apply-settings').status, 0);
    return mark();
  };
  const first = change('CRON_SECRET', 'c'.repeat(40));
  assert.ok(first);
  assert.equal(change('PAID', 'new'), first, 'another setting leaves the jobs alone');
  const second = change('CRON_SECRET', 'd'.repeat(40));
  assert.notEqual(second, first);
  assert.doesNotMatch(first + second, /cccc|dddd/);
});

test('an image built with other public settings does not count as built', (t) => {
  const host = machine(t, { publicSettings: 'a1' });
  assert.equal(host.run('has-images', NEW).status, 0);
  assert.equal(host.run('has-images', NEW, 'a1').status, 0);
  const changed = host.run('has-images', NEW, 'b2');
  assert.equal(changed.status, 1);
  assert.match(changed.stdout, /public settings changed/);
});

test('every file the database container is asked to use is there, and its tool can start', () => {
  const mounted = compose.services.postgres.volumes.map((volume) => volume.split(':'));
  const asked = readFileSync(path.join(HERE, 'host.sh'), 'utf8')
    .split('\n')
    .filter((line) => /(?:^|[\s(])agi_db /.test(line))
    .flatMap((line) => [...line.matchAll(/\s(\/[\w./-]+)/g)].map((match) => match[1]))
    .filter((file) => file !== '/dev/null');
  assert.ok(asked.includes('/work/database.dump'));
  for (const file of asked)
    assert.ok(
      mounted.some(([, target]) => file.startsWith(`${target}/`)),
      `${file} is not in the container`,
    );
  // host.sh fills and empties this folder from outside.
  assert.equal(mounted.find(([, target]) => target === '/work')[0], '/var/lib/agi-host/work');
  const [tool] = mounted.find(([, target]) => target === '/usr/local/bin/agi-db');
  assert.ok(statSync(path.join(HERE, tool)).mode & 0o111, `${tool} is not executable`);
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
  // One network for each pair that talks, so whoever takes over the relay or the scanner meets
  // neither the database's neighbours nor the app's queue, which has no password.
  const together = (one, other) =>
    compose.services[one].networks.filter((name) =>
      compose.services[other].networks.includes(name),
    );
  for (const [one, other] of [
    ['relay', 'web'],
    ['relay', 'redis'],
    ['relay', 'scanner'],
    ['scanner', 'postgres'],
    ['scanner', 'redis'],
    ['scanner', 'gateway'],
    ['gateway', 'postgres'],
    ['gateway', 'redis'],
    ['scheduler', 'postgres'],
  ])
    assert.deepEqual(together(one, other), [], `${one} and ${other}`);
  for (const [one, other] of [
    ['gateway', 'web'],
    ['gateway', 'relay'],
    ['scheduler', 'web'],
    ['web', 'postgres'],
    ['web', 'redis'],
    ['web', 'scanner'],
    ['relay', 'postgres'],
  ])
    assert.deepEqual(
      together(one, other).map((name) => compose.networks[name].internal),
      [true],
      `${one} and ${other}`,
    );
  const ways = Object.entries(compose.networks).filter(([, network]) => !network.internal);
  for (const [name, network] of ways) {
    const users = Object.keys(compose.services).filter((service) =>
      compose.services[service].networks.includes(name),
    );
    assert.equal(users.length, 1, name);
    // The fence knows a way out by this name, and Linux allows fifteen letters.
    assert.match(network.driver_opts['com.docker.network.bridge.name'], /^agi-[a-z-]{1,11}$/, name);
  }
  for (const name of ['postgres', 'redis', 'scheduler'])
    assert.ok(
      compose.services[name].networks.every((network) => compose.networks[network].internal),
      name,
    );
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
    `AGI_PUBLIC_HOST=${HOST}\nAGI_EXTRA_HOSTS=www.${HOST} api.${HOST}\nAGI_REGION=test\nAGI_CRON_SECRET_MARK=m\nAGI_RELEASE_SHA=${NEW}\n` +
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
  assert.equal(services.relay.environment.AGI_DEPLOY_ENV, 'production');
});

const written = (name) =>
  spawnSync('bash', ['-c', 'source "$1"; "$2"', 'test', path.join(HERE, 'host.sh'), name], {
    encoding: 'utf8',
  }).stdout;

test('a container reaches the internet and its name server, and nothing at home', (t) => {
  const root = scratch(t);
  const { bin, calls, stub } = stubs(root);
  for (const name of ['iptables', 'ip6tables']) stub(name, 'case "$1" in -C) exit 1 ;; esac');
  const names = path.join(root, 'resolv.conf');
  writeFileSync(names, '# made\nnameserver 192.168.5.3\nnameserver fd00::1\nsearch lan\n');
  const result = spawnSync('bash', ['-s', names], {
    encoding: 'utf8',
    input: written('fence'),
    env: { PATH: `${bin}:/usr/bin:/bin` },
  });
  assert.equal(result.status, 0, result.stderr);
  const rules = calls()
    .split('\n')
    .filter((line) => line.startsWith('iptables '));
  assert.deepEqual(
    rules.filter((line) => line.includes('--dport 53')),
    [
      'iptables -A AGI-FENCE -d 192.168.5.3 -p udp --dport 53 -j RETURN',
      'iptables -A AGI-FENCE -d 192.168.5.3 -p tcp --dport 53 -j RETURN',
    ],
  );
  assert.ok(rules.includes('iptables -I DOCKER-USER -i agi-+ -j AGI-FENCE'));
  assert.ok(rules.includes('iptables -A AGI-FENCE -d 192.168.0.0/16 -j DROP'));
  for (const bridge of ['agi-+', 'br-+', 'docker0'])
    assert.ok(rules.includes(`iptables -I INPUT -i ${bridge} -p tcp --dport 22 -j DROP`), bridge);
});

test('the tunnel reaches this machine and the internet, not the home or a container', () => {
  const unit = written('tunnel_unit');
  assert.match(unit, /^IPAddressAllow=127\.0\.0\.0\/8 ::1\/128$/m);
  const denied = /^IPAddressDeny=(.*)$/m.exec(unit)[1].split(' ');
  // Docker's own networks are in 172.16.0.0/12: a route written at Cloudflare could else pass the
  // gateway by and post straight into the app's queue.
  for (const range of [
    '10.0.0.0/8',
    '172.16.0.0/12',
    '192.168.0.0/16',
    '169.254.0.0/16',
    'fc00::/7',
  ])
    assert.ok(denied.includes(range), range);
});

test('an update brings the services and the fence of its version, and spares the tunnel', (t) => {
  const host = machine(t);
  const first = host.run('activate', NEW);
  assert.equal(first.status, 0, first.stderr);
  const units = path.join(host.etc, 'units');
  assert.match(readFileSync(path.join(units, 'agi-tunnel.service'), 'utf8'), /IPAddressDeny/);
  assert.match(readFileSync(path.join(host.opt, 'fence.sh'), 'utf8'), /AGI-FENCE/);
  assert.match(host.calls(), /systemctl restart agi-fence\n.*systemctl try-restart agi-tunnel/s);
  const before = host.calls().length;
  assert.equal(host.run('activate', NEW).status, 0);
  assert.doesNotMatch(host.calls().slice(before), /restart agi-/);
});

test('a night is not lost to one bad minute, and no job of the machine hangs for ever', (t) => {
  const root = scratch(t);
  spawnSync('bash', [
    '-c',
    'source "$1"; unit_files "$2"',
    'test',
    path.join(HERE, 'host.sh'),
    root,
  ]);
  const unit = (name) => readFileSync(path.join(root, name), 'utf8');
  assert.match(unit('agi-backup.service'), /^Restart=on-failure$/m);
  assert.match(unit('agi-backup.service'), /^RestartSec=20min$/m);
  assert.match(unit('agi-backup.service'), /^StartLimitBurst=4$/m);
  for (const name of ['agi-backup.service', 'agi-erasures.service', 'agi-watch.service'])
    assert.match(unit(name), /^TimeoutStartSec=\d+/m, name);
  assert.match(unit('agi-watch.timer'), /^OnUnitActiveSec=1min$/m);
});

test('an app that answers nobody is started again, three times an hour at most', (t) => {
  const host = machine(t);
  const restarts = () => (host.calls().match(/^docker restart .*agi-web-1$/gm) ?? []).length;
  const since = path.join(host.state, 'unwell-since');
  const minutes = (count) =>
    writeFileSync(since, `${Math.floor(Date.now() / 1000) - count * 60}\n`);
  assert.equal(host.run('watch').status, 0);
  host.health('true unhealthy');
  assert.equal(host.run('watch').status, 0);
  assert.equal(restarts(), 0, 'a moment is not enough');
  for (let count = 1; count <= 5; count += 1) {
    minutes(3);
    const result = host.run('watch');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(restarts(), Math.min(count, 3));
  }
  assert.match(host.run('status').stdout, /started again .*3 times in the last hour/);
  // One that a person stopped stays stopped.
  const stopped = machine(t);
  stopped.health('false unhealthy');
  assert.equal(stopped.run('watch').status, 0);
  assert.ok(!existsSync(path.join(stopped.state, 'unwell-since')));
});

test('a disk that fills up rings outside before the database stops', (t) => {
  const alarm = (host) =>
    writeFileSync(
      path.join(host.etc, 'host.env'),
      `AGI_PUBLIC_HOST=${HOST}\nAGI_REGION=test\nAGI_BACKUP_HEARTBEAT_URL=https://alarm.example/b\n`,
    );
  const rings = (host) => /alarm\.example\/b\/fail$/m.test(host.calls());
  const roomy = machine(t, { used: 60, database: '5000' });
  alarm(roomy);
  assert.equal(roomy.run('watch').status, 0);
  assert.ok(!rings(roomy));
  const full = machine(t, { used: 85 });
  // A database of 45 GB in 40 free ones: the copy the backup restores at night does not fit.
  const grown = machine(t, { used: 60, database: '45000' });
  for (const host of [full, grown]) {
    alarm(host);
    assert.equal(host.run('watch').status, 0);
    assert.ok(rings(host));
    const asked = host.calls().length;
    assert.equal(host.run('watch').status, 0);
    assert.doesNotMatch(host.calls().slice(asked), /alarm/, 'once an hour');
    assert.match(host.run('status').stdout, /Look at this: .*live\.sh enlarge/);
  }
});

test('status says when nobody outside would hear, and who can knock on SSH', (t) => {
  const host = machine(t);
  const without = host.run('status').stdout;
  assert.match(without, /Alarm for the product: MISSING.*AGI_UPTIME_HEARTBEAT_URL/);
  assert.match(without, /Alarm for backups: MISSING.*AGI_BACKUP_HEARTBEAT_URL/);
  assert.match(without, /SSH port: open/);
  const settings = (address) =>
    `AGI_HOME=mac\nAGI_PUBLIC_HOST=${HOST}\nAGI_BACKUP_HEARTBEAT_URL=${address}\n`;
  const take = (backups, product) => {
    const said = [
      host.send(settings(backups), 'settings'),
      host.send(`AGI_UPTIME_HEARTBEAT_URL='${product}'\n`, 'secret', 'setting'),
    ];
    for (const { status, stderr } of said) assert.equal(status, 0, stderr);
    return said.map(({ stderr }) => stderr);
  };
  const status = () => host.run('status').stdout;

  // Each new address is opened once, so a typing mistake is known the same minute.
  for (const wrong of [
    'https://alarm.example/wrong',
    'http://alarm.example/a',
    'https://alarm.example/a?b',
  ]) {
    if (!wrong.includes('?')) assert.match(take(wrong, wrong)[0], /for backups does not answer/);
    assert.match(take('', wrong)[1], /for the product does not answer/, wrong);
    assert.match(status(), /Alarm for the product: the address did not answer/, wrong);
  }
  take('https://alarm.example/wrong', 'https://alarm.example/a');
  assert.match(status(), /Alarm for backups: the address did not answer/);
  assert.match(status(), /Alarm for the product: connected, .* answered on 20\d\d-/);
  assert.deepEqual(take('https://alarm.example/b', 'https://alarm.example/a'), ['', '']);
  assert.equal(host.calls().match(/alarm\.example\/a$/gm).length, 1, 'the same one only once');
  const connected = status();
  assert.match(connected, /Alarm for backups: connected, .* answered on 20\d\d-/);
  assert.match(connected, /SSH: only from this Mac/);
  assert.doesNotMatch(connected, /MISSING|alarm\.example|live\.sh lock/);

  // An address that came another way, with a restore for example, was never tried.
  writeFileSync(path.join(host.etc, 'host.env'), settings('https://alarm.example/other'));
  writeFileSync(
    path.join(host.etc, 'web.imported.env'),
    "CLERK_SECRET_KEY='k'\nAGI_UPTIME_HEARTBEAT_URL='https://alarm.example/other'\n",
  );
  assert.match(status(), /Alarm for the product: never tried.*\n.*Alarm for backups: never tried/);
});

test('an alarm the app itself cannot reach is not called connected', (t) => {
  const source = readFileSync(
    path.join(REPO, 'apps/web/lib/observability/uptime-heartbeat.ts'),
    'utf8',
  );
  const complaints = source.match(/'Uptime heartbeat [^']+'/g);
  assert.equal(complaints.length, source.match(/logger\.error\(/g).length);
  const host = machine(t, { complaint: complaints[0].slice(1, -1) });
  assert.equal(
    host.send("AGI_UPTIME_HEARTBEAT_URL='https://alarm.example/a'\n", 'secret', 'setting').status,
    0,
  );
  assert.match(host.run('status').stdout, /Alarm for the product: the app could not reach/);
});

test('one setting is changed alone, and taken back when the app is not well with it', (t) => {
  const host = machine(t);
  const read = (name) => readFileSync(path.join(host.etc, name), 'utf8');
  assert.equal(host.send("PAID='new'\n", 'secret', 'setting').status, 0);
  assert.equal(read('web.imported.env'), "CLERK_SECRET_KEY='k'\nPAID='new'\n");
  assert.equal(host.run('setting-names').stdout, 'CLERK_SECRET_KEY\nPAID\n');
  const applied = host.run('apply-settings');
  assert.equal(applied.status, 0, applied.stderr);
  assert.match(read('web.env'), /^PAID='new'$/m);
  assert.equal(host.live(), OLD);
  assert.ok(!existsSync(path.join(host.etc, 'web.imported.env.previous')));
  assert.equal(host.send("PAID=''\n", 'secret', 'setting').status, 0);
  assert.equal(read('web.imported.env'), "CLERK_SECRET_KEY='k'\n");
  assert.match(
    host.send("CLERK_SECRET_KEY=''\n", 'secret', 'setting').stderr,
    /nobody could sign in/,
  );
  assert.match(host.send('PAID=$(reboot)\n', 'secret', 'setting').stderr, /not in the form/);

  // Not well with the new value, well with the one before.
  const unwell = machine(t, { broken: "PAID='bad'" });
  assert.equal(unwell.send("PAID='bad'\n", 'secret', 'setting').status, 0);
  const refused = unwell.run('apply-settings');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /not well with the new settings, so the earlier ones are back/);
  assert.match(readFileSync(path.join(unwell.etc, 'web.imported.env'), 'utf8'), /PAID='a\$b c'/);
  assert.match(readFileSync(path.join(unwell.etc, 'web.env'), 'utf8'), /PAID='a\$b c'/);
  assert.doesNotMatch(refused.stdout + refused.stderr, /'bad'/);
});

test('settings added before the first good start stay, also while another one is missing', (t) => {
  const host = machine(t, { ranWell: false, broken: "PAID='a\\$b c'" });
  const imported = () => readFileSync(path.join(host.etc, 'web.imported.env'), 'utf8');
  assert.equal(host.send("LOG_SALT='one'\n", 'secret', 'setting').status, 0);
  const kept = host.run('apply-settings');
  assert.equal(kept.status, 0, kept.stderr);
  assert.match(kept.stdout, /The next update uses it/);
  assert.equal(host.run('activate', OLD).status, 1);
  assert.match(imported(), /^LOG_SALT='one'$/m);
  assert.equal(host.send("PAID='right'\n", 'secret', 'setting').status, 0);
  const started = host.run('activate', OLD);
  assert.equal(started.status, 0, started.stderr);
  assert.match(imported(), /^LOG_SALT='one'\nPAID='right'$|^PAID='right'\nLOG_SALT='one'$/m);
  // From here on a bad value goes back by itself.
  assert.equal(host.send("LOG_SALT='two'\n", 'secret', 'setting').status, 0);
  assert.ok(existsSync(path.join(host.etc, 'web.imported.env.previous')));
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
  // The limit only ever costs weekly copies.
  const crowded = Array.from({ length: 30 }, (_, index) => day(index, 400));
  assert.equal(planKept(crowded, 3300).kept.length, 8);
  assert.equal(planKept(crowded, 1000).kept.length, 7);
  assert.equal(planKept([day(0, 2000)], 1000).kept.length, 1);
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

test('a workflow file a power cut left empty is named and passed over', (t) => {
  const folder = scratch(t);
  const now = Date.parse('2027-02-01T00:00:00Z');
  const write = (name, content) => {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), content);
  };
  const old = { runId: 'wrun_OLD', status: 'completed', completedAt: '2027-01-01T00:00:00Z' };
  write('runs/wrun_CUT.json', '');
  write('runs/wrun_OLD.json', JSON.stringify(old));
  write('hooks/hook_CUT.json', '{"runId":');
  write('streams/runs/wrun_OLD.json', '');
  write('streams/runs/wrun_WAITS.json', JSON.stringify({ streams: ['strm_WAITS'] }));
  const chunk = (name, daysAgo) => {
    write(`streams/chunks/${name}`, 'text');
    const at = new Date(now - daysAgo * 86_400_000);
    utimesSync(path.join(folder, 'streams/chunks', name), at, at);
  };
  chunk('strm_OLD-chnk_1.bin', 31);
  chunk('strm_WAITS-chnk_1.bin', 31);
  chunk('strm_NEW-chnk_1.bin', 1);
  const chunks = () => readdirSync(path.join(folder, 'streams/chunks')).sort();
  const named = [];
  // While a list that stays cannot be read, nobody knows whose the text is.
  write('streams/runs/wrun_CUT.json', '');
  assert.equal(
    pruneWorkflows(folder, now, (line) => named.push(line)),
    1,
  );
  assert.equal(chunks().length, 3);
  rmSync(path.join(folder, 'streams/runs/wrun_CUT.json'));
  assert.equal(pruneWorkflows(folder, now), 0);
  assert.deepEqual(chunks(), ['strm_NEW-chnk_1.bin', 'strm_WAITS-chnk_1.bin']);
  assert.ok(!existsSync(path.join(folder, 'runs/wrun_OLD.json')));
  assert.ok(existsSync(path.join(folder, 'runs/wrun_CUT.json')));
  for (const name of ['runs/wrun_CUT.json', 'hooks/hook_CUT.json', 'streams/runs/wrun_OLD.json'])
    assert.equal(named.filter((line) => line.includes(path.join(folder, name))).length, 1, name);
});

/** The founder's Mac: ssh, the keychain and git are stand-ins. */
function mac(
  t,
  {
    answers = {},
    settings = `AGI_HOME=server\nAGI_SSH=root@192.0.2.1\nAGI_PUBLIC_HOST=${HOST}\n`,
    build = '',
    keychain = 'echo AGE-SECRET-KEY-1TEST',
  } = {},
) {
  const root = scratch(t);
  const { bin, calls, stub } = stubs(root);
  const home = path.join(root, 'home');
  mkdirSync(path.join(home, '.agi-live'), { recursive: true });
  if (settings) writeFileSync(path.join(home, '.agi-live/live.env'), settings);
  if (build) writeFileSync(path.join(home, '.agi-live/build.env'), build);
  stub('uname', 'echo Darwin');
  stub('sysctl', 'echo $((64 * 1073741824))');
  stub('launchctl', 'exit 1');
  stub('security', keychain);
  stub('ssh', `cat >"${root}/sent"; ${answers.ssh ?? ''}`);
  stub('cloudflared');
  stub('curl', answers.curl ?? 'printf ""');
  return {
    bin,
    stub,
    calls,
    sent: () => readFileSync(path.join(root, 'sent'), 'utf8'),
    run: (...args) => {
      const { first } = typeof args[0] === 'object' ? args.shift() : {};
      return spawnSync(MAC_SHELL, [path.join(HERE, 'live.sh'), ...args], {
        encoding: 'utf8',
        input: '',
        env: {
          PATH: `${first ? `${first}:` : ''}${bin}:/usr/bin:/bin`,
          HOME: home,
          GIT_CONFIG_GLOBAL: '/dev/null',
        },
      });
    },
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
    /ssh .*root@192\.0\.2\.1 .*sudo -n \/usr\/local\/sbin\/agi-host status/,
  );
  assert.match(mac(t, { settings: '' }).run('check').stdout, /Nothing is prepared yet/);
});

test('a machine that lost its own script is not called well', (t) => {
  const studio = mac(t, { answers: { ssh: 'exit 97' } });
  const result = studio.run('backup');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /lost its own script\. Run: live\.sh prepare, then live\.sh update/);
  assert.match(studio.calls(), /test -s \/usr\/local\/sbin\/agi-host \|\| exit 97/);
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

test('a copy from before the key was replaced is opened with the key of that time', (t) => {
  const keychain = [
    'case "$*" in',
    '  dump-keychain*) printf \'    "svce"<blob>="%s"\\n\' "AGI backup key" "Something else" "AGI backup key until 2026-11-02 101010" "AGI backup key until 2026-12-01 101010" ;;',
    '  *"until 2026-11"*) echo AGE-SECRET-KEY-1FIRST ;;',
    '  *"until 2026-12"*) echo AGE-SECRET-KEY-1SECOND ;;',
    '  *"-s AGI backup key -w"*) echo AGE-SECRET-KEY-1NOW ;;',
    '  *) exit 44 ;;',
    'esac',
  ].join('\n');
  const studio = mac(t, { keychain });
  const result = studio.run('test-backup');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(
    studio.sent(),
    'AGE-SECRET-KEY-1NOW\nAGE-SECRET-KEY-1SECOND\nAGE-SECRET-KEY-1FIRST\n',
  );
  assert.doesNotMatch(studio.calls() + result.stdout, /AGE-SECRET-KEY/);
});

test('a restored database can be brought forward, although production was further once', (t) => {
  const root = scratch(t);
  const script = `
    . "$1"
    need_prepared() { :; }
    full_commit() { printf %040d 1; }
    git() { :; }
    choose_way() { SSH=(true); }
    confirm() { :; }
    on_machine() {
      case "$1" in
        database-address) echo 172.20.0.5 ;;
        database-url) echo postgresql://agi_app:local@127.0.0.1:5432/agiworkforce ;;
      esac
    }
    pnpm() { echo "\${AGI_DATABASE_URL#*@} $*"; }
    migrate_database HEAD`;
  const result = spawnSync(MAC_SHELL, ['-c', script, 'test', path.join(HERE, 'live.sh')], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: root },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    result.stdout,
    /^127\.0\.0\.1:55432\/agiworkforce db:migrate -- apply --target production --confirm-production --tunnel --record-differs$/m,
  );
});

/** The part of prepare that looks after the key, with a keychain and a machine that are files. */
function backupKey(
  t,
  { key = '', recipient = '', typed = '', refused = '', command = 'create_backup_key' },
) {
  const root = scratch(t);
  const file = (name) => path.join(root, name);
  mkdirSync(file('.agi-live'));
  writeFileSync(file('.agi-live/live.env'), `AGI_BACKUP_RECIPIENT=${recipient}\n`);
  if (key) writeFileSync(file('AGI backup key'), key);
  const script = `
    source "$1"
    show() { cat >>"$HOME/shown"; }
    ask() { :; }
    confirm() { :; }
    ask_hidden() { printf %s "$TYPED"; }
    on_machine() {
      case "$1" in
        new-key) printf 'AGE-SECRET-KEY-1NEW\\nage1new\\n' ;;
        key-recipient) sed 's/^AGE-SECRET-KEY-1\\(.*\\)$/age1\\1/' | tr A-Z a-z ;;
        *) cat >/dev/null ;;
      esac
    }
    security() {
      local line name rest
      if [ "$1" = -i ]; then
        IFS= read -r line
        echo "$line" >>"$HOME/kept"
        rest=\${line#*-s \\"}; name=\${rest%%\\"*}; rest=\${rest#*-w \\"}
        printf %s "\${rest%%\\"*}" >"$HOME/$name"
      elif [ -n "$REFUSED" ] && [ "\${6:-}" = -w ]; then return 128
      else cat "$HOME/$5" 2>/dev/null; fi
    }
    ${command}`;
  const result = spawnSync(MAC_SHELL, ['-c', script, 'test', path.join(HERE, 'live.sh')], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: root, TYPED: typed, REFUSED: refused },
  });
  const read = (name) => (existsSync(file(name)) ? readFileSync(file(name), 'utf8') : '');
  return {
    ...result,
    keychain: Object.fromEntries(
      readdirSync(root)
        .filter((name) => name.startsWith('AGI backup key'))
        .map((name) => [name, read(name)]),
    ),
    recipient: /^AGI_BACKUP_RECIPIENT=(.*)$/m.exec(read('.agi-live/live.env'))[1],
    kept: read('kept'),
    shown: read('shown'),
  };
}

test('a new Mac keeps the key that opens the backups there are', (t) => {
  for (const recipient of ['', 'age1old', 'age1other']) {
    const prepared = backupKey(t, { key: 'AGE-SECRET-KEY-1OLD', recipient });
    assert.equal(prepared.status, 0, prepared.stderr);
    assert.deepEqual(prepared.keychain, { 'AGI backup key': 'AGE-SECRET-KEY-1OLD' });
    assert.equal(prepared.recipient, 'age1old');
    assert.equal(prepared.kept + prepared.shown, '');
  }
  const pasted = backupKey(t, { typed: 'AGE-SECRET-KEY-1OLD' });
  assert.deepEqual(pasted.keychain, { 'AGI backup key': 'AGE-SECRET-KEY-1OLD' }, pasted.stderr);
  assert.equal(pasted.recipient, 'age1old');
  assert.equal(pasted.shown, '');
  // A locked keychain shows no key, and that is no reason for another one.
  const locked = backupKey(t, { recipient: 'age1old' });
  assert.match(locked.stderr, /Unlock it, or paste the key/);
  assert.equal(locked.recipient, 'age1old');
  assert.deepEqual(locked.keychain, {});
  const nonsense = backupKey(t, { typed: 'hunter2' });
  assert.match(nonsense.stderr, /not a backup key/);
  assert.deepEqual(nonsense.keychain, {});
});

test('a backup key is made when there is none, and only replaced on request', (t) => {
  const first = backupKey(t, {});
  assert.deepEqual(first.keychain, { 'AGI backup key': 'AGE-SECRET-KEY-1NEW' }, first.stderr);
  assert.equal(first.recipient, 'age1new');
  assert.match(first.shown, /password manager[\s\S]*AGE-SECRET-KEY-1NEW/);

  const replaced = backupKey(t, {
    key: 'AGE-SECRET-KEY-1OLD',
    recipient: 'age1old',
    command: 'replace_backup_key',
  });
  assert.equal(replaced.status, 0, replaced.stderr);
  assert.equal(replaced.recipient, 'age1new');
  const { 'AGI backup key': current, ...earlier } = replaced.keychain;
  assert.equal(current, 'AGE-SECRET-KEY-1NEW');
  assert.match(Object.keys(earlier).join(), /^AGI backup key until \d{4}-\d\d-\d\d /);
  assert.deepEqual(Object.values(earlier), ['AGE-SECRET-KEY-1OLD']);

  // The keychain has a key and does not show it: a new one would take its place.
  const refused = backupKey(t, {
    key: 'AGE-SECRET-KEY-1OLD',
    recipient: 'age1old',
    refused: 'yes',
    command: 'replace_backup_key',
  });
  assert.match(refused.stderr, /does not show/);
  assert.deepEqual(refused.keychain, { 'AGI backup key': 'AGE-SECRET-KEY-1OLD' });
  assert.equal(refused.recipient, 'age1old');
});

/** What a healthy Mac answers when it is asked how it is set up; `changed` replaces an answer. */
function studioMac(t, changed = {}, options = {}) {
  const studio = mac(t, {
    settings: `AGI_HOME=mac\nAGI_PUBLIC_HOST=${HOST}\n`,
    answers: { ssh: 'echo "The product: well"' },
    ...options,
  });
  const answers = {
    fdesetup: 'echo true',
    pmset: 'echo " sleep 0"; echo " autorestart 1"',
    launchctl: '',
    defaults: 'echo 0',
    df: 'echo header; echo "/dev/disk 1 1 104857600 1% /"',
    dscl: 'echo "GroupMembership: root $(/usr/bin/id -un)"',
    tmutil: 'echo "[Excluded]    $2"',
    netstat: 'echo "tcp4 0 0 *.22 *.* LISTEN"; echo "tcp4 0 0 127.0.0.1.8787 *.* LISTEN"',
    sudo: '',
    ...changed,
  };
  for (const [name, answer] of Object.entries(answers)) studio.stub(name, answer);
  return studio;
}

test('check names what would let the daily account, a backup disk or the network in', (t) => {
  const healthy = studioMac(t).run('check');
  assert.equal(healthy.status, 0, healthy.stderr);
  assert.doesNotMatch(healthy.stdout, /Look at this/);
  assert.match(healthy.stdout, /Open to your home network: port 22\n/);

  const daily = studioMac(t, { dscl: 'echo "GroupMembership: root agiserver daily"' }).run('check');
  assert.match(daily.stdout, /daily is an administrator too.*Standard/);
  const copied = studioMac(t, { tmutil: 'echo "[Included]    $2"' }).run('check');
  assert.match(copied.stdout, /Time Machine would copy/);
});

test('no program runs from a folder that another account can change', (t) => {
  const studio = mac(t);
  for (const mode of [0o775, 0o757]) {
    const shared = mkdtempSync(path.join(tmpdir(), 'agi-shared-'));
    t.after(() => rmSync(shared, { recursive: true, force: true }));
    chmodSync(shared, mode);
    for (const name of ['git', 'ssh'])
      writeFileSync(path.join(shared, name), `#!/bin/bash\ntouch "${shared}/ran"\n`, {
        mode: 0o755,
      });
    const result = studio.run({ first: shared }, 'update', 'HEAD');
    assert.equal(result.status, 0, result.stderr);
    assert.ok(!existsSync(path.join(shared, 'ran')));
  }
});

test('the way back to Neon uses the tools of the computer it runs on', (t) => {
  const studio = mac(t);
  const home = path.join(path.dirname(studio.bin), 'home');
  // As Homebrew leaves its folder: every administrator of that computer may write to it.
  const shared = path.join(home, 'homebrew');
  mkdirSync(shared);
  chmodSync(shared, 0o775);
  for (const name of ['age', 'docker', 'node'])
    writeFileSync(path.join(shared, name), '#!/bin/bash\n', { mode: 0o755 });
  writeFileSync(path.join(home, 'agi-production.env'), '');
  const result = studio.run({ first: shared }, 'copy-to-neon');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /agi-production\.env is there already/);
});

/** One command of live.sh with a person who answers `typed`, on a Mac that has settings. */
function answered(t, command, { typed = '', files = {}, machineAnswers = '' } = {}) {
  const root = scratch(t);
  mkdirSync(path.join(root, '.agi-live'));
  for (const [name, content] of Object.entries({
    'live.env': `AGI_HOME=mac\nAGI_PUBLIC_HOST=${HOST}\nAGI_BACKUP_HEARTBEAT_URL=\n`,
    'build.env': "NEXT_PUBLIC_A='1'\nNEXT_PUBLIC_B='2'\n",
    ...files,
  }))
    writeFileSync(path.join(root, '.agi-live', name), content);
  const script = `
    source "$1"
    ask() { printf %s "$TYPED"; }
    ask_hidden() { printf %s "$TYPED"; }
    confirm() { echo "asked: $1 [$2]"; }
    on_machine() {
      echo "$*" >>"$HOME/asked"
      case "$1" in secret | settings) cat >"$HOME/sent" ;; esac
      case "$1" in ${machineAnswers || 'x) ;;'} esac
    }
    ${command}`;
  const result = spawnSync(MAC_SHELL, ['-c', script, 'test', path.join(HERE, 'live.sh')], {
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: root, TYPED: typed },
  });
  const read = (name) =>
    existsSync(path.join(root, name)) ? readFileSync(path.join(root, name), 'utf8') : '';
  return { ...result, root, read, asked: read('asked'), sent: read('sent') };
}

test('one key of the app is changed without the file it once came from', (t) => {
  const changed = answered(t, 'change_one_setting OPENAI_API_KEY', { typed: 'sk-$new "x"' });
  assert.equal(changed.status, 0, changed.stderr);
  assert.equal(changed.sent, 'OPENAI_API_KEY=\'sk-$new "x"\'\n');
  assert.equal(changed.asked, 'secret setting\napply-settings\n');
  assert.doesNotMatch(changed.stdout + changed.stderr + changed.asked, /sk-/);

  // Built into the app, so running it again is not enough.
  const open = answered(t, 'change_one_setting NEXT_PUBLIC_B', { typed: 'new' });
  assert.equal(open.read('.agi-live/build.env'), "NEXT_PUBLIC_A='1'\nNEXT_PUBLIC_B='new'\n");
  assert.equal(open.asked, 'secret setting\n');
  assert.match(open.stdout, /live\.sh update/);

  const alarm = answered(t, 'change_one_setting AGI_BACKUP_HEARTBEAT_URL', {
    typed: 'https://alarm.example/b',
  });
  assert.equal(alarm.asked, 'settings\n');
  assert.match(alarm.sent, /^AGI_BACKUP_HEARTBEAT_URL=https:\/\/alarm\.example\/b$/m);
  assert.equal(alarm.sent.match(/HEARTBEAT/g).length, 1);

  const removed = answered(t, 'change_one_setting OPENAI_API_KEY');
  assert.match(removed.stdout, /asked: OPENAI_API_KEY is removed.*\[remove\]/);
  assert.equal(removed.sent, "OPENAI_API_KEY=''\n");
  for (const [name, typed, reason] of [
    ['DATABASE_URL', 'postgres://x', /decides/],
    ['STRIPE_CHECKOUT_ENABLED', '', /true or false/],
    ['OPENAI_API_KEY', "it's", /cannot be carried/],
    ['bad name', 'x', /name the setting/],
  ]) {
    const refused = answered(t, `change_one_setting "${name}"`, { typed });
    assert.equal(refused.status, 1, name);
    assert.match(refused.stderr, reason);
    assert.equal(refused.asked, '');
  }
});

test('a setting that would change nothing is refused, with the way that does', (t) => {
  const machineNames = readFileSync(path.join(HERE, 'host.env.example'), 'utf8').match(
    /^AGI_\w+/gm,
  );
  assert.ok(machineNames.includes('AGI_SCANNER'));
  for (const name of machineNames) {
    if (['AGI_BACKUP_HEARTBEAT_URL', 'AGI_BACKUP_MAX_MB'].includes(name)) continue;
    const refused = answered(t, `change_one_setting ${name}`, { typed: 'on' });
    assert.equal(refused.status, 1, name);
    assert.match(refused.stderr, /live\.env.*prepare/, name);
    assert.equal(refused.asked, '');
  }
  const settings = `AGI_HOME=mac\nAGI_RELAY_HOST=relay.${HOST}\nAGI_SCANNER=on\n`;
  for (const name of ['SIGNALING_HTTP_URL', 'UPLOAD_SCAN_WEBHOOK_URL', 'UPLOAD_SCAN_REQUIRED']) {
    const refused = answered(t, `change_one_setting ${name}`, {
      typed: 'x',
      files: { 'live.env': settings },
    });
    assert.equal(refused.status, 1, name);
    assert.match(refused.stderr, /this machine decides/, name);
    assert.equal(refused.asked, '');
    // Without our own relay and scanner the setting counts.
    assert.equal(answered(t, `change_one_setting ${name}`, { typed: 'x' }).status, 0, name);
  }
  // What compose.yaml says goes before what the settings say.
  const fixed = Object.keys(compose.services.web.environment);
  const { values } = readSettings(fixed.map((name) => `${name}="x"\n`).join(''));
  assert.deepEqual(values, {});
});

test('a settings file that is refused or shorter than the last one replaces nothing unasked', (t) => {
  const file = path.join(scratch(t), 'production.env');
  const names = { machineAnswers: "setting-names) printf 'CLERK_SECRET_KEY\\nLOST_KEY\\n' ;;" };
  writeFileSync(file, 'CLERK_SECRET_KEY="k"\nNEXT_PUBLIC_A="new"\n');
  const refused = answered(t, 'import_settings', { typed: file, ...names });
  assert.equal(refused.status, 1);
  assert.match(refused.read('.agi-live/build.env'), /NEXT_PUBLIC_A='1'/);
  assert.equal(refused.sent, '');

  writeFileSync(file, 'CLERK_SECRET_KEY="k"\nPEM="a\\nb"\nSTRIPE_CHECKOUT_ENABLED="false"\n');
  const uncarried = answered(t, 'import_settings', { typed: file, ...names });
  assert.equal(uncarried.status, 1);
  assert.equal(uncarried.sent, '');

  writeFileSync(
    file,
    'CLERK_SECRET_KEY="k"\nNEXT_PUBLIC_A="new"\nSTRIPE_CHECKOUT_ENABLED="false"\n',
  );
  const taken = answered(t, 'import_settings', { typed: file, ...names });
  assert.equal(taken.status, 0, taken.stderr);
  assert.match(taken.stdout, /asked: .*LOST_KEY.*\[replace\]/s);
  assert.match(taken.sent, /^STRIPE_CHECKOUT_ENABLED='false'$/m);
  assert.equal(taken.read('.agi-live/build.env'), "NEXT_PUBLIC_A='new'\n");
});

test('a larger disk, and the memory a scanner needs, reach a machine that exists', (t) => {
  const steps = (typed, files, refuse = '') =>
    answered(
      t,
      `switch_vm() { echo "vm $1" >>"$HOME/asked"; }
       lima() { echo "lima $*" >>"$HOME/asked"; ${refuse} }
       df() { echo header; echo "/dev/disk 1 1 209715200 1% /"; }
       sysctl() { echo $((64 * 1073741824)); }
       enlarge_vm ${typed}`,
      { files },
    );
  const larger = steps('200');
  assert.equal(larger.status, 0, larger.stderr);
  assert.equal(larger.asked, 'stop\nvm off\nlima edit live --memory 8 --disk 200\nvm on\nstart\n');
  const scanner = steps('', { 'live.env': 'AGI_HOME=mac\nAGI_SCANNER=on\n' });
  assert.match(scanner.asked, /lima edit live --memory 12\n/);
  assert.equal(scanner.read('.agi-live/memory-gb'), '12\n');
  const refused = steps('200', {}, 'return 1;');
  assert.equal(refused.status, 1);
  assert.match(refused.asked, /vm on\nstart\n$/);
  assert.match(refused.stderr, /runs again as it was/);
  for (const wrong of ['lots', '900']) assert.equal(steps(wrong).asked, '', wrong);
});

/** Functions of live.sh on a Mac whose questions, machine and system service are stand-ins. */
function onMac(t, command, { programs = {}, functions = '', settings = 'AGI_HOME=mac\n' } = {}) {
  const root = scratch(t);
  const { bin, calls, stub } = stubs(root);
  const home = path.join(root, 'home');
  const shared = path.join(root, 'shared');
  for (const folder of [path.join(home, '.agi-live'), shared])
    mkdirSync(folder, { recursive: true });
  writeFileSync(path.join(home, '.agi-live/live.env'), settings);
  for (const [name, body] of Object.entries(programs)) stub(name, body.replaceAll('ROOT', root));
  const script = `
    source "$1"
    show() { cat >/dev/null; }
    ask() { echo "asked: $1" >&2; echo answer; }
    ask_hidden() { echo "hidden-\${1%% *}"; }
    confirm() { echo "confirm: $1"; }
    saved_key() { echo AGE-SECRET-KEY-1NOW; }
    replaced_keys() { echo AGE-SECRET-KEY-1OLD; }
    ${functions.replaceAll('ROOT', root)}
    ${command}`;
  const result = spawnSync(MAC_SHELL, ['-c', script, 'test', path.join(HERE, 'live.sh')], {
    encoding: 'utf8',
    input: '',
    env: { PATH: `${bin}:${process.env.PATH}`, HOME: home, AGI_SHARED_FOLDER: shared },
  });
  return {
    ...result,
    root,
    home,
    calls: calls(),
    file: (name) => readFileSync(path.join(root, name), 'utf8'),
  };
}

test('a restore says when its backup was made before anybody agrees, and takes that one', (t) => {
  const now = Date.parse('2027-01-08T08:00:00Z');
  assert.equal(madeAgo('2027-01-08T02:35:00.000Z', now), 'made 2027-01-08 02:35 UTC, 5 hours ago');
  assert.equal(madeAgo('2027-01-05T02:35:00.000Z', now), 'made 2027-01-05 02:35 UTC, 3 days ago');
  const functions = `
    on_machine() {
      case "$1" in
        list-backups) echo 'Our list is not readable; made again from the store.'; printf 'backups/b.tar.age  12 MB  made today\nbackups/a.tar.age  11 MB  made before\n' ;;
        *) echo "machine: $*"; cat >/dev/null ;;
      esac
    }`;
  const newest = onMac(t, 'recover_copy', { functions });
  assert.equal(newest.status, 0, newest.stderr);
  assert.match(
    newest.stdout,
    /made today[\s\S]*confirm: [\s\S]*machine: recover backups\/b\.tar\.age/,
  );
  const named = onMac(t, 'recover_copy backups/a.tar.age', { functions });
  assert.match(named.stdout, /made before[\s\S]*machine: recover backups\/a\.tar\.age/);
  const unknown = onMac(t, 'recover_copy backups/c.tar.age', { functions });
  assert.equal(unknown.status, 1);
  assert.match(unknown.stderr, /no such backup/);
  assert.doesNotMatch(unknown.stdout, /machine: recover/);
  const word = onMac(t, 'recover_copy Our', { functions });
  assert.match(word.stderr, /no such backup/);
});

test('the list of backups holds nothing but backups, also when ours has to be made again', async (t) => {
  const listing = (key) =>
    `<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>${key}</Key><Size>9000000</Size></Contents></ListBucketResult>`;
  const server = http.createServer((request, response) => {
    response.end(
      request.url.includes('list-type')
        ? listing('backups/2027-01-05T02-35-00-000Z.tar.age')
        : '{"copies": [',
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const keys = path.join(scratch(t), 'keys');
  writeFileSync(keys, 'id\nsecret\n');
  const { stdout, stderr } = await promisify(execFile)(
    process.execPath,
    [path.join(HERE, 'backup-store.mjs'), 'list'],
    {
      env: {
        AGI_BACKUP_ENDPOINT: `http://127.0.0.1:${server.address().port}`,
        AGI_BACKUP_BUCKET: 'backups',
        AGI_BACKUP_KEYS_FILE: keys,
        AGI_BACKUP_MAX_MB: '9000',
      },
    },
  );
  assert.match(stdout, /^backups\/2027-01-05T02-35-00-000Z\.tar\.age {2}9\.0 MB {2}made [^\n]*\n$/);
  assert.match(stderr, /list of backups is not readable/);
});

/** The system service of the machine: told to end, it needs a moment, and cannot be loaded then. */
const slowService = {
  sudo: '[ "$1" = launchctl ] || { cat >/dev/null; exit 0; }; "$@"',
  sleep: '',
  launchctl: [
    'case "$1" in',
    '  bootout) [ ! -e ROOT/loaded ] || echo 2 >ROOT/ending; exit 36 ;;',
    '  print) [ -e ROOT/loaded ] || exit 113',
    '    if [ -e ROOT/ending ]; then n=$(($(cat ROOT/ending) - 1)); echo "$n" >ROOT/ending; [ "$n" -gt 0 ] || rm -f ROOT/loaded ROOT/ending; fi ;;',
    '  bootstrap) [ ! -e ROOT/loaded ] || exit 5; touch ROOT/loaded ROOT/restarted ;;',
    'esac',
  ].join('\n'),
};

test('a healthy machine is not restarted, and one that must be is loaded once it has ended', (t) => {
  const functions = 'vm_answers() { :; }; touch ROOT/loaded; DAEMON_PLIST=ROOT/service.plist';
  const left = onMac(
    t,
    'live_daemon >ROOT/service.plist; switch_vm on'.replaceAll('ROOT', '$HOME/..'),
    {
      programs: slowService,
      functions,
    },
  );
  assert.equal(left.status, 0, left.stderr);
  assert.doesNotMatch(left.calls, /bootout|bootstrap/);
  assert.doesNotMatch(left.stdout, /confirm/);

  const changed = onMac(t, 'switch_vm on', { programs: slowService, functions });
  assert.equal(changed.status, 0, changed.stderr);
  assert.match(changed.stdout, /confirm: .*away for about two minutes/);
  assert.ok(existsSync(path.join(changed.root, 'restarted')));
});

test('a scanner this Mac cannot carry beside a build is refused, and the checks hear the size', (t) => {
  const note = (gigabytes, scanner) =>
    onMac(t, 'note_memory', {
      programs: { sysctl: `echo $((${gigabytes} * 1073741824))` },
      settings: `AGI_HOME=mac\nAGI_SCANNER=${scanner}\n`,
    });
  const small = note(32, 'on');
  assert.equal(small.status, 1);
  assert.match(small.stderr, /AGI_SCANNER=off/);
  assert.equal(note(32, 'off').file('shared/agi-live-memory-gb'), '8\n');
  assert.equal(note(48, 'on').file('shared/agi-live-memory-gb'), '12\n');
});

test('a second way back to Neon on the same day gets a name of its own', (t) => {
  const back = onMac(t, 'move_back', {
    functions:
      'on_machine() { echo "machine: $*"; cat >/dev/null; }; node() { cat >/dev/null; echo; }',
  });
  assert.equal(back.status, 0, back.stderr);
  assert.match(back.stdout, /machine: hand-back agiworkforce_back_\d{8}_\d{6}\n/);
});

const STORE = 'AGI_BACKUP_ENDPOINT=https://store.example\nAGI_BACKUP_BUCKET=copies\n';

test('a new machine gets the settings of the app out of a backup before anything runs', (t) => {
  const fetched = onMac(t, 'fetch_settings', {
    settings: `AGI_HOME=mac\n${STORE}`,
    programs: {
      node: 'cat "$AGI_BACKUP_KEYS_FILE" >ROOT/keys; echo "$AGI_BACKUP_ENDPOINT $AGI_BACKUP_BUCKET" >ROOT/store; printf sealed >"$3"',
    },
    functions: `on_machine() { echo "$*" >ROOT/asked; cat >ROOT/sent; echo "NEXT_PUBLIC_A='1'"; }`,
  });
  assert.equal(fetched.status, 0, fetched.stderr);
  assert.equal(fetched.file('keys'), 'hidden-R2\nhidden-R2\n');
  assert.equal(fetched.file('store'), 'https://store.example copies\n');
  assert.equal(fetched.file('asked'), 'settings-from-backup\n');
  assert.equal(fetched.file('sent'), 'AGE-SECRET-KEY-1NOW\nAGE-SECRET-KEY-1OLD\n\nsealed');
  assert.equal(fetched.file('home/.agi-live/build.env'), "NEXT_PUBLIC_A='1'\n");
  assert.deepEqual(readdirSync(path.join(fetched.home, '.agi-live')).sort(), [
    'build.env',
    'live.env',
  ]);
  assert.doesNotMatch(fetched.calls + fetched.stdout, /AGE-SECRET|hidden-R2/);
});

test('without our machine a backup still reaches Neon, with deleted people marked', (t) => {
  const run = (marked) =>
    onMac(t, 'copy_to_neon', {
      settings: '',
      programs: {
        node: [
          'case "$1 $2" in',
          '  *backup-store.mjs*) printf sealed >"$3" ;;',
          `  *settings.mjs*) cat >/dev/null; echo "PGUSER='u'" ;;`,
          '  *erasures.mjs*) cat "$AGI_ERASURE_KEY_FILE" "$AGI_BACKUP_KEYS_FILE" >ROOT/match; echo "erased|gone|"; cat >/dev/null ;;',
          'esac',
        ].join('\n'),
        age: 'mkdir -p ROOT/in; cd ROOT/in; for n in database.dump database.dump.manifest erasure-key; do echo "$n" >"$n"; done; echo 2027-01-05T02:35:00Z >made; echo cafe >release; printf "CLERK_SECRET_KEY=\'k\'\\nSTRIPE_CHECKOUT_ENABLED=\'true\'\\n" >web.imported.env; tar -cf - *',
        docker: [
          'for word in "$@"; do case "$word" in *:/work) folder=${word%:/work} ;; esac; done',
          'case "$*" in',
          '  *" restore "*) cp "$folder/elsewhere" ROOT/elsewhere ;;',
          '  *" accounts") echo "account|gone" ;;',
          `  *" erase-again") cat >ROOT/again; echo ${marked} ;;`,
          'esac',
        ].join('\n'),
      },
    });
  const good = run(1);
  assert.equal(good.status, 0, good.stderr);
  const [, name] = /in Neon as (agiworkforce_back_\d{8}_\d{6})/.exec(good.stdout);
  assert.equal(good.file('elsewhere'), `PGUSER='u'\nPGDATABASE='${name}'\nAGI_DB_OWNER=$PGUSER\n`);
  assert.ok(good.calls.includes(`restore /work/database.dump ${name}`));
  assert.match(good.calls, /pgvector\/pgvector:pg17@sha256:[0-9a-f]{64} /);
  assert.equal(good.file('match'), 'erasure-key\nhidden-R2\nhidden-R2\n');
  assert.equal(good.file('again'), 'erased|gone|\n');
  assert.match(good.stdout, /ran version cafe/);
  const settings = path.join(good.home, 'agi-production.env');
  assert.equal(statSync(settings).mode & 0o077, 0);
  // Work that goes on there would charge for credits the copy does not know yet.
  assert.equal(
    readFileSync(settings, 'utf8'),
    "STRIPE_CHECKOUT_ENABLED='false'\nCLERK_SECRET_KEY='k'\n",
  );
  assert.match(good.stdout, /STRIPE_CHECKOUT_ENABLED .*it was 'true'/);
  // Nothing of customers stays on the computer that did it.
  assert.deepEqual(readdirSync(path.join(good.home, '.agi-live')), ['live.env']);
  const bad = run(0);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /could not be marked. Do not use agiworkforce_back/);
  assert.deepEqual(readdirSync(path.join(bad.home, '.agi-live')), ['live.env']);
});

test('nothing strange reaches the machine as a command', (t) => {
  const studio = mac(t);
  assert.match(studio.run('logs', 'web; reboot').stderr, /not allowed/);
  assert.match(studio.run('update', 'no-such-version').stderr, /I do not know the version/);
  assert.doesNotMatch(studio.calls(), /^ssh/m);
  assert.equal(studio.run('dance').status, 2);
});

test('update names the public settings the images must be built with', (t) => {
  const settings = `AGI_HOME=server\nAGI_SSH=root@192.0.2.1\nAGI_PUBLIC_HOST=${HOST}\n`;
  const asked = (build) => {
    const studio = mac(t, { settings, build });
    const result = studio.run('update', 'HEAD');
    assert.equal(result.status, 0, result.stderr);
    return /has-images [0-9a-f]{40} ?([0-9a-f]{64})?$/m.exec(studio.calls())[1];
  };
  const one = asked("NEXT_PUBLIC_A='1'\nNEXT_PUBLIC_B='2'\n");
  assert.match(one, /^[0-9a-f]{64}$/);
  assert.equal(asked("NEXT_PUBLIC_B='2'\nNEXT_PUBLIC_A='1'\n"), one);
  assert.notEqual(asked("NEXT_PUBLIC_A='1'\nNEXT_PUBLIC_B='3'\n"), one);
  assert.equal(asked(''), undefined);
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
  assert.equal(definition.timezone, 'UTC');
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
