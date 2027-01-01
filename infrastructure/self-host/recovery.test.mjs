// What we promise about old data: a backup is gone after 35 days, and nobody who deleted their
// account comes back with a restored one.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';

import { createObjectStore, signRequest } from '../../scripts/lib/object-store.mjs';
import { createBackups } from './backup-store.mjs';
import { matchErasures, saveErasures } from './erasures.mjs';

const HERE = fileURLToPath(new URL('.', import.meta.url));
const DAY = 86_400_000;
const SECRET = 's'.repeat(64);

function memoryStore({ lockedDays = 0, now = () => 0 } = {}) {
  const objects = new Map();
  let version = 0;
  return {
    objects,
    get: async (key) => objects.get(key) ?? null,
    put: async (key, body, { condition = {} }) => {
      const current = objects.get(key);
      if (condition['if-none-match'] === '*' && current) return false;
      if (condition['if-match'] && condition['if-match'] !== current?.etag) return false;
      objects.set(key, { body: Buffer.from(body), etag: `v${(version += 1)}`, at: now() });
      return true;
    },
    list: async (prefix) => ({
      objects: [...objects]
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, { body }]) => ({ key, size: body.length })),
      complete: true,
    }),
    delete: async (key) => {
      if (now() - objects.get(key).at < lockedDays * DAY) throw new Error('locked');
      objects.delete(key);
    },
  };
}

const INDEX = 'index/backups.json';
const START = Date.parse('2027-01-01T02:35:00Z');

/** A bucket and a clock; `night` makes one backup of that many bytes and lets a day pass. */
function nights({ lockedDays = 0, maxBytes = 1e6 } = {}) {
  const clock = { time: START };
  const store = memoryStore({ lockedDays, now: () => clock.time });
  const lines = [];
  const backups = createBackups({
    store,
    maxBytes,
    now: () => new Date(clock.time),
    log: (line) => lines.push(line),
  });
  return {
    store,
    clock,
    lines,
    backups,
    stored: () => [...store.objects.keys()].filter((key) => key.startsWith('backups/')).sort(),
    age: async () => Number(/(\d+) days/.exec((await backups.check())[0])[1]),
    night: async (size = 10) => {
      const result = await backups.put(Buffer.alloc(size, String(clock.time)));
      clock.time += DAY;
      return result;
    },
  };
}

test('a copy the lock protects is tried again until it is gone', async () => {
  // No room for a weekly copy, so each night one that is still locked has to go.
  const { backups, night, lines, stored, age } = nights({ lockedDays: 9, maxBytes: 70 });
  for (let count = 0; count < 60; count += 1) {
    assert.equal((await night()).kept, Math.min(count + 1, 7));
    assert.ok((await age()) <= 10, `night ${count}`);
  }
  assert.ok(lines.some((line) => /locked; tried again/.test(line)));
  assert.ok(stored().length <= 10);
  assert.ok((await backups.list()).every((copy) => copy.sha256 || copy.at));
});

test('with the usual schedule no copy gets older than the 30 days of the rule in the bucket', async () => {
  const { backups, night, clock, age, stored } = nights({ lockedDays: 7 });
  for (let count = 0; count < 90; count += 1) {
    await night();
    assert.ok((await age()) <= 30, `night ${count}`);
  }
  // The machine stood still for forty days. That is said, and the next good night clears it.
  clock.time += 40 * DAY;
  assert.match((await backups.check())[0], /days\. We promise 35/);
  await night();
  assert.equal(stored().length, 1);
});

test('a database that outgrows the limit is still kept for seven days, and a person is told', async () => {
  const { backups, night, lines, stored, age } = nights({ maxBytes: 110 });
  for (let count = 0; count < 45; count += 1) assert.equal((await night(10)).look, false);
  assert.ok(stored().length > 7);
  assert.deepEqual(lines, []);

  // Eleven copies of this size are more than the limit, so weekly ones begin to go.
  assert.equal((await night(11)).look, true);
  assert.match(lines.at(-1), /raise AGI_BACKUP_MAX_MB/);
  assert.match((await backups.check()).join('\n'), /raise AGI_BACKUP_MAX_MB/);

  // From here one copy alone is larger than the limit.
  for (let count = 0; count < 45; count += 1) {
    const { look, held, kept } = await night(200);
    assert.deepEqual({ look, held, kept }, { look: true, held: false, kept: 7 }, `night ${count}`);
    assert.ok((await age()) <= 35);
  }
  assert.equal((await backups.get()).bytes.length, 200);
});

test('losing our own list, once or every night, costs no copy', async () => {
  const usual = nights();
  const once = nights();
  const always = nights();
  const broken = nights();
  for (let count = 0; count < 60; count += 1) {
    if (count === 20) once.store.objects.delete(INDEX);
    always.store.objects.delete(INDEX);
    if (count === 20) broken.store.objects.get(INDEX).body = Buffer.from('{"copies": [');
    for (const each of [usual, once, always, broken]) await each.night();
    assert.deepEqual(once.stored(), usual.stored(), `night ${count}`);
    assert.deepEqual(always.stored(), usual.stored(), `night ${count}`);
    assert.deepEqual(broken.stored(), usual.stored(), `night ${count}`);
  }
  assert.ok(usual.stored().length >= 9);

  // Without a checksum a copy is still handed out, and that is said.
  always.store.objects.delete(INDEX);
  const newest = usual.stored().at(-1);
  assert.equal((await always.backups.get()).entry.name, newest);
  assert.match(always.lines.at(-1), /checksum is not known/);
  // With one, a changed copy is refused, whatever the bucket says about it.
  usual.store.objects.get(newest).body = Buffer.from('changed...');
  await assert.rejects(() => usual.backups.get(), /missing or damaged/);
  usual.store.objects.delete(newest);
  await usual.backups.get();
  assert.match(usual.lines.at(-1), /no longer in the store/);
});

test('a file we did not make is named and never deleted', async () => {
  const { store, night, backups, stored, lines } = nights();
  const foreign = ['backups/2020-01-01.tar.age', 'backups/2027-99-01T02-35-00-000Z.tar.age'];
  for (const name of foreign) store.objects.set(name, { body: Buffer.alloc(999), at: 0 });
  for (let count = 0; count < 45; count += 1) assert.equal((await night()).held, false);
  for (const name of foreign) assert.ok(stored().includes(name));
  assert.match(lines.at(-1), /left alone: "backups\/2020-01-01\.tar\.age"/);
  assert.match((await backups.check()).join('\n'), /left alone/);
  assert.ok((await backups.list()).every((copy) => !foreign.includes(copy.name)));
});

test('a listing that is cut short, missing or without the new copy deletes nothing', async () => {
  const { store, night, backups, stored } = nights();
  for (let count = 0; count < 30; count += 1) await night();
  const { list } = store;
  const before = stored();
  for (const answer of [
    async (prefix) => ({ objects: (await list(prefix)).objects.slice(0, 2), complete: false }),
    async () => {
      throw new Error('refused');
    },
    async (prefix) => ({ objects: (await list(prefix)).objects.slice(0, -1), complete: true }),
    async () => ({ objects: [], complete: true }),
  ]) {
    store.list = answer;
    assert.equal((await night()).held, true);
    assert.ok(before.every((name) => stored().includes(name)));
  }
  store.list = async () => ({ objects: [], complete: false });
  assert.match((await backups.check()).join('\n'), /did not list everything/);
  assert.equal(await backups.oldestDay(), null);
  store.list = list;
  assert.equal((await night()).held, false);
  assert.ok(stored().length < before.length + 4);
});

test('a backup that shrank to less than half keeps every earlier one until a person has looked', async () => {
  const { store, night, backups, stored, lines } = nights();
  for (let count = 0; count < 30; count += 1) await night(100);
  const before = stored();
  for (let count = 0; count < 10; count += 1) {
    // Not only the first small night: on the second one the last copy is small too.
    assert.equal((await night(49)).held, true);
    if (count === 4) store.objects.delete(INDEX);
  }
  assert.ok(before.every((name) => stored().includes(name)));
  assert.match(lines.at(-1), /less than half .* accept-small-backup/);
  assert.match((await backups.check()).join('\n'), /accept-small-backup/);
  await backups.accept();
  assert.doesNotMatch((await backups.check()).join('\n'), /accept/);
  assert.equal((await night(49)).held, false);
  assert.ok(stored().length < before.length + 5);
  assert.equal((await night(24)).held, true);
  // Back to its size by itself, for instance after a restore: nothing to ask any more.
  assert.equal((await night(60)).held, false);
});

test('the store lists what it holds with a signature it accepts', async (t) => {
  const credentials = { accessKeyId: 'id', secretAccessKey: 'secret', region: 'auto' };
  let cut = false;
  const server = http.createServer((request, response) => {
    const stamp = request.headers['x-amz-date'].replace(
      /^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/,
      '$1-$2-$3T$4:$5:$6Z',
    );
    const expected = signRequest({
      method: 'GET',
      url: `http://${request.headers.host}${request.url}`,
      ...credentials,
      now: new Date(stamp),
    });
    response.statusCode = request.headers.authorization === expected.authorization ? 200 : 403;
    response.end(
      `<ListBucketResult>${cut === null ? '' : `<IsTruncated>${cut}</IsTruncated>`}<Contents><Key>backups/a</Key><Size>7</Size></Contents><Contents><Size>8</Size><Key>${new URL(request.url, 'http://x').searchParams.get('prefix')}b</Key></Contents></ListBucketResult>`,
    );
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const store = createObjectStore({
    endpoint: `http://127.0.0.1:${server.address().port}`,
    bucket: 'agi-backups',
    ...credentials,
  });
  const objects = [
    { key: 'backups/a', size: 7 },
    { key: 'backups/b', size: 8 },
  ];
  assert.deepEqual(await store.list('backups/'), { objects, complete: true });
  cut = true;
  assert.equal((await store.list('backups/')).complete, false);
  cut = null;
  assert.equal((await store.list('backups/')).complete, false);
});

/** The list with a clock and a bucket whose oldest copy the test names. */
function erasures({ store = memoryStore(), secret = SECRET } = {}) {
  const state = { day: '2027-01-10', oldest: '2027-01-01' };
  return {
    store,
    state,
    save: (text) =>
      saveErasures({
        store,
        secret,
        text,
        now: () => new Date(`${state.day}T12:00:00Z`),
        oldestDay: async () => {
          if (state.oldest instanceof Error) throw state.oldest;
          return state.oldest;
        },
      }),
    match: (ids, made = `${state.day}T13:00:00Z`) =>
      matchErasures({
        store,
        secret,
        made,
        text: ids.map((id) => `account|${id}\n`).join(''),
      }),
    list: () => JSON.parse(store.objects.get('erasures/list.json').body.toString()),
  };
}

test('the list of deleted accounts names nobody and finds everybody', async () => {
  const { store, save, match } = erasures();
  await save(
    'erased|user_gone|\ndue|user_leaving|2027-02-01T00:00:00Z\ndue|user_unsure|2027-02-01T00:00:00Z\n',
  );
  // One came back on their decision; one more is gone. A restored database forgot user_gone.
  await save('erased|user_later|\ndue|user_leaving|2027-02-01T00:00:00Z\naccount|user_unsure|\n');
  // A workspace leaves no other trace than its date, and that is enough.
  await save('due|workspace|2027-01-20T00:00:00Z\n');
  // A damaged database that knows nobody takes nobody off the list.
  await save('');
  assert.equal((await save('erased|user_later|\n')).written, false);
  assert.doesNotMatch(store.objects.get('erasures/list.json').body.toString(), /user_|workspace/);
  assert.deepEqual(
    await match([
      'user_gone',
      'user_stays',
      'user_leaving',
      'user_unsure',
      'user_later',
      'workspace',
    ]),
    [
      'erased|user_gone|',
      'due|user_leaving|2027-02-01T00:00:00Z',
      'erased|user_later|',
      'due|workspace|2027-01-20T00:00:00Z',
    ],
  );
});

test('a deleted account leaves the list after 60 days, and the database cannot put it back', async () => {
  const { state, save, match, list } = erasures();
  const everybody = 'erased|user_gone|2027-01-10T09:00:00Z\naccount|user_stays|\n';
  await save(`${everybody}due|workspace|2027-01-10T00:00:00Z\n`);
  await save(everybody);
  state.oldest = '2027-02-10';
  state.day = '2027-03-10';
  await save(everybody);
  assert.equal(Object.keys(list().erased).length + Object.keys(list().due).length, 2, 'day 59');
  state.day = '2027-03-11';
  await save(everybody);
  assert.deepEqual([list().erased, list().due], [{}, {}], 'day 60');
  // The app's own table still knows this account, also when the bucket does not answer.
  state.oldest = new Error('no answer');
  assert.equal((await save(everybody)).written, false);

  // A copy from before that, kept elsewhere, is refused; those we still store are not.
  await assert.rejects(
    () => match(['user_gone'], '2027-01-10T02:35:00Z'),
    /only answers from 2027-01-11/,
  );
  assert.deepEqual(await match(['user_stays'], '2027-02-10T02:35:00Z'), []);
});

test('a line stays while a stored copy could bring the person back, or nobody knows', async () => {
  const { state, save, list } = erasures();
  await save('erased|user_gone|2027-01-10T09:00:00Z\n');
  state.day = '2027-06-01';
  // Made on the day of the deletion, so perhaps before it; no copy at all; no answer.
  for (const oldest of ['2027-01-09', '2027-01-10', null, new Error('no answer')]) {
    state.oldest = oldest;
    await save('');
    assert.equal(Object.keys(list().erased).length, 1, String(oldest));
  }
  state.oldest = '2027-01-11';
  await save('');
  assert.deepEqual(list().erased, {});
});

test('the day is the day the deletion ended, also when a restore made it necessary again', async () => {
  const { state, save, list } = erasures();
  await save('erased|user_gone|\n');
  state.day = '2027-02-01';
  await save('erased|user_gone|\n');
  assert.deepEqual(Object.values(list().erased), ['2027-02-01'], 'still running');
  await save('erased|user_gone|2027-01-31T09:00:00Z\n');
  assert.deepEqual(Object.values(list().erased), ['2027-02-01'], 'never earlier');
  state.day = '2027-04-20';
  await save('erased|user_gone|2027-04-20T09:00:00Z\n');
  assert.deepEqual(Object.values(list().erased), ['2027-04-20']);
});

test('a list without days counts from today, and still answers', async () => {
  const { store, state, save, match, list } = erasures();
  await save('erased|user_gone|\ndue|workspace|2027-01-20T00:00:00Z\n');
  const { key, erased, due } = list();
  const [plan] = Object.entries(due);
  const old = { key, erased: Object.keys(erased), due: { [plan[0]]: plan[1].date } };
  store.objects.get('erasures/list.json').body = Buffer.from(JSON.stringify(old));
  const answer = ['erased|user_gone|', 'due|workspace|2027-01-20T00:00:00Z'];
  assert.deepEqual(await match(['user_gone', 'workspace'], '2026-12-01T00:00:00Z'), answer);
  state.day = '2027-05-01';
  await save('');
  assert.deepEqual(Object.values(list().erased), ['2027-05-01']);
  assert.equal(Object.values(list().due)[0].missed, '2027-05-01');
  assert.deepEqual(await match(['user_gone', 'workspace']), answer);
});

test('without the list, the key or the time of the copy nobody is told that all is well', async () => {
  const { store, save, match } = erasures();
  await assert.rejects(() => match([]), /no list/);
  await save('erased|user_gone|\n');
  await assert.rejects(() => match(['user_gone'], ''), /does not say when/);
  // Made anew today, it knows nothing about workspaces deleted before.
  await assert.rejects(() => match(['user_gone'], '2027-01-09T00:00:00Z'), /only answers from/);
  const other = erasures({ store, secret: 'o'.repeat(64) });
  await assert.rejects(() => other.match(['user_gone']), /another key/);
  // A new machine with a key of its own must not write over the old list.
  await assert.rejects(() => other.save(''), /another key/);
});

const REPLAYED =
  '200 {"outstanding":1,"replayed":1,"failed":0,"needsPerson":0,"deferred":0,"listingTruncated":false,"delivery":"not_needed"}';

// host.sh runs on Linux only and uses what a Mac lacks: flock, and the date and sed of GNU.
const onLinux = process.platform === 'linux' ? test : test.skip;

/** A machine whose docker, tunnel and backups are stand-ins; `left` is what still-there answers. */
function machine(
  t,
  {
    left = [2, 1, 0],
    match = 'erased|user_gone|',
    list = 0,
    check = 'echo looked',
    put = 0,
    payments = [REPLAYED],
    workflows,
    save = 0,
    settings = "CLERK_SECRET_KEY='from-backup'\n",
    fresh = false,
    again = 'echo 1',
    prune = 0,
    elsewhere = 0,
    used = 30,
    database = '',
    silent = 0,
    damaged = 0,
    rebuilt = 0,
  } = {},
) {
  const root = mkdtempSync(path.join(tmpdir(), 'agi-recovery-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const [bin, etc, opt, state] = ['bin', 'etc', 'opt', 'var'].map((name) => path.join(root, name));
  const commit = 'a'.repeat(40);
  const release = path.join(opt, 'releases', commit);
  for (const directory of [
    bin,
    `${etc}/secrets`,
    `${release}/infrastructure`,
    `${state}/work`,
    `${state}/outbox`,
    `${state}/schedule`,
  ])
    mkdirSync(directory, { recursive: true });
  cpSync(HERE, path.join(release, 'infrastructure/self-host'), { recursive: true });
  symlinkSync(release, path.join(opt, 'current'));
  writeFileSync(
    path.join(etc, 'host.env'),
    'AGI_PUBLIC_HOST=product.example\nAGI_REGION=test\nAGI_BACKUP_RECIPIENT=age1test\nAGI_BACKUP_HEARTBEAT_URL=https://alarm.example/backup\n',
  );
  writeFileSync(path.join(etc, 'web.imported.env'), "CLERK_SECRET_KEY='old'\n");
  for (const name of ['app-password', 'redis-password', 'erasure-key', 'backup-keys'])
    writeFileSync(path.join(etc, 'secrets', name), 'local'.repeat(10));
  writeFileSync(path.join(root, 'left'), left.join('\n'));
  writeFileSync(path.join(root, 'payments'), payments.join('\n'));
  const bundle = path.join(root, 'bundle');
  mkdirSync(bundle);
  for (const [name, content] of Object.entries({
    'database.dump': 'd',
    'database.dump.manifest': 'm',
    'web.imported.env': settings,
    'erasure-key': 'k'.repeat(64),
    made: '2027-01-05T02:35:00Z\n',
    release: `${commit}\n`,
  }))
    writeFileSync(path.join(bundle, name), content);
  spawnSync('tar', ['-cf', path.join(bundle, 'workflows.tar'), '--files-from', '/dev/null']);
  const log = path.join(root, 'calls.log');
  // Compose makes a network and a volume only for a service it has made; `docker run` needs both.
  const complete = path.join(root, 'complete');
  if (!fresh) writeFileSync(complete, '');
  const running = path.join(root, 'running');
  writeFileSync(running, 'web\nscheduler\npostgres\n');
  const stub = (name, body = '') => {
    writeFileSync(path.join(bin, name), `#!/bin/bash\necho "${name} $*" >>"${log}"\n${body}\n`);
    chmodSync(path.join(bin, name), 0o755);
  };
  stub(
    'docker',
    [
      `case "$*" in run*" agi_out "*) [ -e "${complete}" ] || { echo "network agi_out not found" >&2; exit 125; } ;; esac`,
      'case "$*" in',
      `  *pg_isready*) n=$(cat "${root}/asked" 2>/dev/null || echo 0); echo $((n + 1)) >"${root}/asked"; [ $n -ge ${silent} ] ;;`,
      `  *pg_database_size*) echo "${database}" ;;`,
      `  *pg_amcheck*) exit ${damaged} ;;`,
      `  *"DROP EXTENSION"*) [ ${damaged} != 1 ] ;;`,
      `  *" -f -") cat >>"${root}/rebuilt"; [ ${rebuilt} = 0 ] ;;`,
      `  *"network inspect"*) [ -e "${complete}" ] ;;`,
      `  *" create") touch "${complete}" ;;`,
      `  *" ps --status running"*) cat "${running}" ;;`,
      `  *" stop web scheduler") sed -e '/web/d' -e '/scheduler/d' "${running}" >"${root}/next"; mv "${root}/next" "${running}"; cat >/dev/null ;;`,
      `  *" start web scheduler") printf 'web\\nscheduler\\n' >>"${running}" ;;`,
      `  *"agi-db still-there"*) head -1 "${root}/left"; sed 1d "${root}/left" >"${root}/next"; mv "${root}/next" "${root}/left" ;;`,
      `  *" replay-stripe-events "*) head -1 "${root}/payments"; sed 1d "${root}/payments" >"${root}/next"; mv "${root}/next" "${root}/payments" ;;`,
      `  *" up --detach "*) grep -s STRIPE_CHECKOUT_ENABLED "${etc}/web.env" >>"${log}" || true ;;`,
      '  *"agi-db accounts"*) echo "account|user_gone" ;;',
      `  *"erasures.mjs match"*) cat >/dev/null; [ ${list} = 0 ] || exit 1; echo "${match}" ;;`,
      `  *"erasures.mjs save"*) cat >/dev/null; exit ${save} ;;`,
      `  *"agi-db erase-again"*) cat >>"${root}/marked"; ${again} ;;`,
      workflows
        ? `  *"volume inspect"*) [ -e "${complete}" ] && echo "${workflows}" ;;`
        : '  *"volume inspect"*) exit 1 ;;',
      `  *"agi-db dump"*) touch "${state}/work/database.dump" "${state}/work/database.dump.manifest" ;;`,
      `  *"SELECT datname"*) echo agiworkforce_before_20200101000000; echo "agiworkforce_before_$(date -u +%Y%m%d%H%M%S)" ;;`,
      `  *"backup-store.mjs check"*) ${check} ;;`,
      `  *"backup-store.mjs get"*) mkdir -p "${state}/outbox"; echo sealed >"${state}/outbox/bundle.age" ;;`,
      `  *"backup-store.mjs put"*) exit ${put} ;;`,
      `  *prune-workflows.mjs*) exit ${prune} ;;`,
      `  *run/agi/elsewhere*" restore "*) exit ${elsewhere} ;;`,
      '  *) cat >/dev/null ;;',
      'esac',
    ].join('\n'),
  );
  for (const name of ['chown', 'systemctl', 'sleep']) stub(name);
  // The script runs on a Linux server. On a developer's Mac these are missing or differ.
  if (process.platform === 'darwin') {
    stub('flock');
    stub(
      'date',
      '[ "$2" = -d ] || exec /bin/date "$@"; exec /bin/date -j -u -f %Y%m%d%H%M%S "${3}000000" "$4"',
    );
    stub('awk', 'case "$*" in */proc/meminfo) echo 16000 ;; *) exec /usr/bin/awk "$@" ;; esac');
  }
  stub('df', `echo header; echo "/dev/x 102400000 1 71680000 ${used}% /"`);
  stub(
    'install',
    'case "$*" in *web.imported.env | *agi-host.part) cp "${@: -2:1}" "${@: -1}" ;; esac',
  );
  stub('sync');
  stub(
    'age',
    `case "$*" in *--decrypt*) cat "$3" >"${root}/identities"; cat >/dev/null; cd "${bundle}"; tar -cf - * ;; *) tar -xOf - made >"${root}/made" ;; esac`,
  );
  stub(
    'curl',
    `[ ! -e "${root}/deaf" ] || case "$*" in *alarm.example*) exit 22 ;; esac
while [ $# -gt 0 ]; do [ "$1" = -o ] && echo "${commit}" >"$2"; shift; done; printf 200`,
  );
  return {
    etc,
    state,
    root,
    commit,
    release,
    bundle,
    forget: () => rmSync(path.join(opt, 'current')),
    running: () => readFileSync(running, 'utf8'),
    identities: () => readFileSync(path.join(root, 'identities'), 'utf8'),
    pack: (content) => writeFileSync(path.join(bundle, 'web.imported.env'), content),
    marked: () => (existsSync(`${root}/marked`) ? readFileSync(`${root}/marked`, 'utf8') : ''),
    shut: () => existsSync(path.join(state, 'closed')),
    calls: () => (existsSync(log) ? readFileSync(log, 'utf8') : ''),
    run: (input, ...args) =>
      spawnSync('bash', [path.join(HERE, 'host.sh'), ...args], {
        encoding: 'utf8',
        input,
        env: {
          PATH: `${bin}:/usr/bin:/bin`,
          AGI_ETC: etc,
          AGI_OPT: opt,
          AGI_VAR: state,
          AGI_ERASE_TRIES: '5',
          AGI_LOCK_WAIT: '1',
        },
      }),
  };
}
const KEY = 'AGE-SECRET-KEY-1TEST\n';

onLinux('after a restore the door opens only when the deleted accounts are deleted again', (t) => {
  const host = machine(t);
  const restored = host.run(KEY, 'recover');
  assert.equal(restored.status, 0, restored.stderr);
  assert.equal(host.marked(), 'erased|user_gone|\n');
  assert.ok(host.shut());
  assert.equal(readFileSync(path.join(host.etc, 'secrets/erasure-key'), 'utf8'), 'k'.repeat(64));
  const calls = host.calls();
  const at = (text) => {
    assert.ok(calls.includes(text), text);
    return calls.indexOf(text);
  };
  assert.match(calls, /erasures\.mjs match 2027-01-05T02:35:00Z/);
  // Marked while nobody can reach it, shut, and only then put in place of the live database.
  assert.ok(at('agi-db erase-again') < at('systemctl stop agi-tunnel'));
  assert.ok(
    at('systemctl stop agi-tunnel') < at('compose --env-file') ||
      calls.includes('stop web scheduler'),
  );
  assert.doesNotMatch(calls, /systemctl start agi-tunnel/);

  const started = host.run('', 'start');
  assert.equal(started.status, 0, started.stderr);
  assert.match(started.stdout, /while 2 accounts or workspaces are deleted again/);
  assert.match(started.stdout, /The product is open/);
  assert.ok(!host.shut());
  const after = host.calls();
  assert.ok(
    after.lastIndexOf('purge-deleted-accounts') < after.indexOf('systemctl start agi-tunnel'),
  );
  assert.match(after, /drain-background-jobs/);
});

onLinux(
  'what was paid after the copy is applied before anybody, or a scheduled purchase, comes in',
  (t) => {
    const partly = REPLAYED.replace('"deferred":0', '"deferred":7');
    const host = machine(t, {
      payments: ['500 {"error":"Internal server error"}', partly, REPLAYED],
    });
    const on = path.join(host.state, 'schedule/on');
    writeFileSync(on, '');
    assert.equal(host.run(KEY, 'recover').status, 0);
    assert.ok(!existsSync(on), 'the jobs wait while the product is shut');
    assert.match(host.run('', 'start-jobs').stderr, /restore is not finished/);

    const started = host.run('', 'start');
    assert.equal(started.status, 0, started.stderr);
    const calls = host.calls();
    // Since the moment of the copy, not only what Stripe could not deliver.
    assert.equal(calls.match(/ replay-stripe-events 2027-01-05T02:35:00Z$/gm).length, 3);
    assert.ok(calls.lastIndexOf('still-there') < calls.indexOf(' replay-stripe-events '));
    assert.ok(calls.lastIndexOf(' replay-stripe-events ') < calls.indexOf('start agi-tunnel'));
    assert.match(started.stdout, /paid since that backup is applied/);
    assert.ok(existsSync(on), 'they were on before the restore');

    const failed = REPLAYED.replace('"failed":0', '"failed":1');
    const again = machine(t, { payments: [failed, REPLAYED] });
    assert.equal(again.run(KEY, 'recover').status, 0);
    const second = again.run('', 'start');
    assert.equal(second.status, 0, second.stderr);
    assert.equal(again.calls().match(/ replay-stripe-events /g).length, 2);
    assert.match(second.stdout, /paid since that backup is applied/);

    for (const answer of ['500 {"error":"x"}', failed]) {
      const unread = machine(t, { payments: Array(100).fill(answer) });
      writeFileSync(path.join(unread.state, 'schedule/on'), '');
      assert.equal(unread.run(KEY, 'recover').status, 0);
      const refused = unread.run('', 'start');
      assert.equal(refused.status, 1);
      assert.match(refused.stderr, /not all applied, so the product stays shut/);
      assert.ok(refused.stderr.includes(answer));
      assert.ok(unread.shut());
      assert.doesNotMatch(unread.calls(), /start agi-tunnel/);
      assert.ok(!existsSync(path.join(unread.state, 'schedule/on')));
    }

    const open = REPLAYED.replace('200', '500').replace('"needsPerson":0', '"needsPerson":2');
    const person = machine(t, { payments: [open] });
    assert.equal(person.run(KEY, 'recover').status, 0);
    const told = person.run('', 'start');
    assert.equal(told.status, 0, told.stderr);
    assert.match(told.stdout, /payments .*need a person[\s\S]*"needsPerson":2/);
    // A rehearsal on a machine that is not the live home starts no jobs.
    assert.ok(!existsSync(path.join(person.state, 'schedule/on')));
  },
);

onLinux('no card is charged by work that goes on before the payments are applied', (t) => {
  const settings = "CLERK_SECRET_KEY='k'\nSTRIPE_CHECKOUT_ENABLED='true'\n";
  const host = machine(t, { settings, payments: ['500 {"error":"x"}', REPLAYED] });
  assert.equal(host.run(KEY, 'recover').status, 0);
  assert.equal(host.run(settings, 'secret', 'web').status, 0);
  const started = host.run('', 'start');
  assert.equal(started.status, 0, started.stderr);
  const steps = host
    .calls()
    .match(/^STRIPE_CHECKOUT_ENABLED.*|replay-stripe-events|start agi-tunnel/gm);
  assert.deepEqual(steps, [
    "STRIPE_CHECKOUT_ENABLED='false'",
    'replay-stripe-events',
    'replay-stripe-events',
    "STRIPE_CHECKOUT_ENABLED='true'",
    'start agi-tunnel',
  ]);
  assert.match(readFileSync(path.join(host.etc, 'web.imported.env'), 'utf8'), /'true'/);
});

onLinux('a backup of an open restore counts from the time of the copy that was put back', (t) => {
  const host = machine(t);
  const made = () => {
    const result = host.run('', 'backup');
    assert.equal(result.status, 0, result.stderr);
    return readFileSync(path.join(host.root, 'made'), 'utf8');
  };
  assert.equal(host.run(KEY, 'recover').status, 0);
  // What was paid since then is not in it, so a restore of this backup has to ask from there.
  assert.equal(made(), '2027-01-05T02:35:00Z\n');
  assert.equal(host.run('', 'start').status, 0);
  assert.ok(Math.abs(Date.now() - Date.parse(made().trim())) < 60_000);
});

onLinux(
  'settings a restore replaces are kept, named without their values, and can come back',
  (t) => {
    const host = machine(t);
    const imported = path.join(host.etc, 'web.imported.env');
    writeFileSync(imported, "CLERK_SECRET_KEY='new-secret'\nSAME='x'\nADDED='later'\n");
    const restored = host.run(KEY, 'recover');
    assert.equal(restored.status, 0, restored.stderr);
    const [kept] = readdirSync(host.etc).filter((name) =>
      name.startsWith('web.imported.env.before'),
    );
    assert.ok(kept);
    assert.match(readFileSync(path.join(host.etc, kept), 'utf8'), /new-secret/);
    assert.equal(statSync(path.join(host.etc, kept)).mode & 0o077, 0);
    assert.match(restored.stdout, /ADDED CLERK_SECRET_KEY SAME/);
    assert.match(restored.stdout, /live\.sh newer-settings/);
    assert.doesNotMatch(restored.stdout + restored.stderr, /new-secret|from-backup/);

    assert.match(readFileSync(imported, 'utf8'), /from-backup/);
    assert.equal(host.run('', 'newer-settings').status, 0);
    assert.match(readFileSync(imported, 'utf8'), /new-secret/);
    assert.match(readFileSync(path.join(host.etc, 'web.env'), 'utf8'), /new-secret/);
    assert.match(machine(t).run('', 'newer-settings').stderr, /no newer settings/);
  },
);

onLinux('a second restore keeps the newest settings, also those imported in between', (t) => {
  const host = machine(t);
  const imported = path.join(host.etc, 'web.imported.env');
  const recover = () => {
    const result = host.run(KEY, 'recover');
    assert.equal(result.status, 0, result.stderr);
    return result.stdout;
  };
  const kept = () =>
    readdirSync(host.etc)
      .filter((name) => name.startsWith('web.imported.env.before-'))
      .map((name) => readFileSync(path.join(host.etc, name), 'utf8'));
  const back = () => {
    assert.equal(host.run('', 'newer-settings').status, 0);
    return readFileSync(imported, 'utf8');
  };
  // Left by a restore some days ago.
  writeFileSync(`${imported}.before-20200101000000`, "CLERK_SECRET_KEY='days-ago'\n");
  writeFileSync(imported, "CLERK_SECRET_KEY='leaked'\n");
  recover();
  // An earlier copy: what lies here came from a backup and is not kept as if it were newer.
  host.pack("CLERK_SECRET_KEY='earlier'\n");
  assert.match(recover(), /those of the backup again: CLERK_SECRET_KEY/);
  assert.equal(kept().length, 2);
  assert.match(back(), /'leaked'/);

  recover();
  assert.equal(host.run("CLERK_SECRET_KEY='replaced'\n", 'secret', 'web').status, 0);
  assert.match(recover(), /those of the backup again: CLERK_SECRET_KEY/);
  assert.match(back(), /'replaced'/);

  // The first copy of this round has the settings that are here, the second has not.
  const same = machine(t);
  writeFileSync(
    path.join(same.etc, 'web.imported.env.before-20200101000000'),
    "CLERK_SECRET_KEY='days-ago'\n",
  );
  writeFileSync(path.join(same.etc, 'web.imported.env'), "CLERK_SECRET_KEY='from-backup'\n");
  assert.equal(same.run(KEY, 'recover').status, 0);
  same.pack("CLERK_SECRET_KEY='earlier'\n");
  assert.equal(same.run(KEY, 'recover').status, 0);
  assert.equal(same.run('', 'newer-settings').status, 0);
  assert.match(readFileSync(path.join(same.etc, 'web.imported.env'), 'utf8'), /'from-backup'/);
});

onLinux('a copy from before the key was replaced opens with the keys of that time', (t) => {
  const host = machine(t);
  const keys = 'AGE-SECRET-KEY-1NEW\nAGE-SECRET-KEY-1OLD\n';
  assert.equal(host.run(keys, 'recover').status, 0);
  assert.equal(host.identities(), keys);
  for (const input of ['hunter2\n', 'AGE-SECRET-KEY-1NEW\nhunter2\n'])
    assert.match(host.run(input, 'restore-test').stderr, /not the backup key/);
  assert.match(host.run('', 'restore-test').stderr, /no backup key arrived/);
});

onLinux('a copy taken from the old home never deletes the database it replaces', (t) => {
  const host = machine(t);
  const result = host.run("PGHOST='old'\n", 'take-over');
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(host.calls(), /DROP DATABASE (?!IF EXISTS agi_incoming)/);
  assert.match(result.stdout, /kept as agiworkforce_before_\d{14} for 7 days/);
});

onLinux(
  'work that is being written while the backup packs it does not stop the backup',
  async (t) => {
    const workflows = mkdtempSync(path.join(tmpdir(), 'agi-workflows-'));
    const stop = path.join(workflows, '..', `${path.basename(workflows)}.stop`);
    const writer = spawn('bash', [
      '-c',
      'cd "$1"; mkdir chunks; for n in $(seq 4000); do echo x >"chunks/$n"; done; echo ready; n=0; until [ -e "$2" ]; do n=$((n + 1)); echo x >"chunks/part"; mv chunks/part "chunks/new$n"; rm -f "chunks/new$((n - 50))"; done',
      'writer',
      workflows,
      stop,
    ]);
    t.after(() => {
      writeFileSync(stop, '');
      writer.kill();
      rmSync(workflows, { recursive: true, force: true, maxRetries: 5 });
      rmSync(stop, { force: true });
    });
    await new Promise((resolve) => writer.stdout.once('data', resolve));
    const host = machine(t, { workflows });
    for (let night = 0; night < 3; night += 1) {
      const result = host.run('', 'backup');
      assert.equal(result.status, 0, result.stderr);
    }
    assert.equal(host.calls().match(/backup-store\.mjs put/g).length, 3);
    const missing = machine(t, { workflows: `${workflows}/nowhere` }).run('', 'backup');
    assert.notEqual(missing.status, 0);
  },
);

onLinux('a list of deleted accounts that was not written is not noted as written', (t) => {
  const host = machine(t, { save: 1 });
  const result = host.run('', 'backup');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /could not be written down/);
  assert.match(host.run('', 'status').stdout, /not written down in the last two hours/);
});

onLinux('an account that will not go keeps the product shut', (t) => {
  const host = machine(t, { left: Array(9).fill(1) });
  assert.equal(host.run(KEY, 'recover').status, 0);
  const started = host.run('', 'start');
  assert.equal(started.status, 1);
  assert.match(
    started.stderr,
    /1 deleted accounts or workspaces still have data, so the product stays shut/,
  );
  assert.ok(host.shut());
  assert.doesNotMatch(host.calls(), /systemctl start agi-tunnel/);
});

onLinux('a restore that cannot learn who was deleted changes nothing', (t) => {
  const host = machine(t, { list: 1 });
  assert.equal(host.run(KEY, 'recover').status, 1);
  assert.ok(!host.shut());
  assert.doesNotMatch(host.calls(), /stop web scheduler|stop agi-tunnel/);
  assert.match(readFileSync(path.join(host.etc, 'web.imported.env'), 'utf8'), /'old'/);
});

onLinux('looking by hand needs a written reason first', (t) => {
  const host = machine(t);
  assert.match(host.run('', 'open-database').stderr, /asks for the reason first/);
  assert.match(host.run('short\n', 'note-access').stderr, /write down why/);
  assert.equal(host.run('A customer reports a missing invoice\n', 'note-access').status, 0);
  assert.equal(host.run('', 'open-database').status, 0);
  assert.match(host.calls(), /default_transaction_read_only=on postgres psql/);
  assert.match(
    host.run('', 'access-log').stdout,
    /reason: A customer reports a missing invoice\n.*open-database/,
  );
  assert.match(host.run('', 'open-database').stderr, /asks for the reason first/);
});

onLinux('a database that a restore replaced is dropped after a week, not before', (t) => {
  const host = machine(t);
  const result = host.run('', 'backup');
  assert.equal(result.status, 0, result.stderr);
  const dropped = host.calls().match(/DROP DATABASE "[^"]+"/g);
  assert.deepEqual(dropped, ['DROP DATABASE "agiworkforce_before_20200101000000"']);
});

onLinux('an earlier copy than the newest can be put back by its name', (t) => {
  const host = machine(t);
  const name = 'backups/2027-01-05T02-35-00-000Z.tar.age';
  assert.equal(host.run(KEY, 'recover', name).status, 0);
  assert.ok(host.calls().includes(`backup-store.mjs get /outbox/bundle.age ${name}`));
});

onLinux('a backup that a person must look at is stored, and the alarm is left to ring', (t) => {
  const good = machine(t);
  assert.equal(good.run('', 'backup').status, 0);
  assert.match(good.calls(), /alarm\.example/);
  const small = machine(t, { put: 3 });
  const result = small.run('', 'backup');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /The monitor is not told/);
  assert.doesNotMatch(small.calls(), /alarm\.example/);
  assert.match(small.run('', 'status').stdout, /Last backup: 0 hours ago/);
  const lost = machine(t, { put: 1 });
  assert.equal(lost.run('', 'backup').status, 1);
  assert.match(lost.run('', 'status').stdout, /Last backup: never/);
});

onLinux('a backup waits for a database that is still starting, and gives up in the end', (t) => {
  const late = machine(t, { silent: 4 });
  const result = late.run('', 'backup');
  assert.equal(result.status, 0, result.stderr);
  assert.match(late.calls(), /(sleep 5\n.*pg_isready.*\n){4}/);
  const never = machine(t, { silent: 999 }).run('', 'backup');
  assert.equal(never.status, 1);
  assert.match(never.stderr, /the database does not answer/);
});

onLinux('a full disk costs the trial of the backup, not the backup, and rings the alarm', (t) => {
  // 70 GB are free and the database has 65: a second copy does not fit beside it.
  const grown = machine(t, { database: '65000' });
  const result = grown.run('', 'backup');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /not tried out/);
  assert.match(grown.calls(), /backup-store\.mjs put/);
  assert.doesNotMatch(grown.calls(), /agi-db restore|alarm\.example/);

  const full = machine(t, { used: 85 });
  assert.equal(full.run('', 'backup').status, 0);
  assert.match(full.calls(), /agi-db restore/);
  assert.doesNotMatch(full.calls(), /alarm\.example/);
});

onLinux('an alarm that does not answer is said', (t) => {
  const host = machine(t);
  assert.equal(host.run('', 'backup').status, 0);
  assert.match(host.run('', 'status').stdout, /Alarm for backups: connected/);
  writeFileSync(path.join(host.root, 'deaf'), '');
  assert.equal(host.run('', 'backup').status, 0);
  assert.match(host.run('', 'status').stdout, /Alarm for backups: the address did not answer/);
  rmSync(path.join(host.root, 'deaf'));
  assert.equal(host.run('', 'backup').status, 0);
  assert.match(host.run('', 'status').stdout, /Alarm for backups: connected/);
});

onLinux('a damaged database is said, and what the look needed is taken away again', (t) => {
  const looked = (options) => {
    const host = machine(t, options);
    const result = host.run('', 'check-data');
    assert.match(host.calls(), /CREATE EXTENSION.*\n.*pg_amcheck.*\n.*DROP EXTENSION/);
    const file = path.join(host.root, 'rebuilt');
    return { ...result, rebuilt: existsSync(file) ? readFileSync(file, 'utf8') : '' };
  };
  const whole = looked();
  assert.equal(whole.status, 0, whole.stderr);
  assert.match(whole.stdout, /whole.*search indexes were made anew/);
  assert.match(whole.rebuilt, /REINDEX INDEX CONCURRENTLY/);
  const damaged = looked({ damaged: 2 });
  assert.equal(damaged.status, 1);
  assert.match(damaged.stderr, /damaged.*Make no backup now/);
  assert.equal(damaged.rebuilt, '');
  // The look itself broke off: the server went away, or the program was ended for its memory.
  for (const code of [1, 137]) {
    const broken = looked({ damaged: code });
    assert.equal(broken.status, 1);
    assert.match(broken.stderr, /did not finish.*nothing is known/, String(code));
    assert.doesNotMatch(broken.stderr + broken.stdout, /is damaged|earlier one|whole/);
  }
  const unsearchable = looked({ rebuilt: 1 });
  assert.equal(unsearchable.status, 1);
  assert.match(unsearchable.stderr, /search index could not be made anew/);
});

onLinux('the machine passes on what the store says about its copies', (t) => {
  assert.match(machine(t).run('', 'status').stdout, /looked/);
  const silent = machine(t, { check: 'exit 1' }).run('', 'status').stdout;
  assert.match(silent, /Oldest backup: the store did not answer/);
  assert.match(silent, /Deleted accounts: not written down in the last two hours/);
});

onLinux('a new machine makes the network and the volume before a copy goes through them', (t) => {
  const workflows = mkdtempSync(path.join(tmpdir(), 'agi-workflows-'));
  t.after(() => rmSync(workflows, { recursive: true, force: true }));
  for (const [input, command] of [
    ["PGHOST='old'\n", 'take-over'],
    [KEY, 'restore-test'],
    [KEY, 'recover'],
    ['', 'list-backups'],
    ['', 'backup'],
  ]) {
    const host = machine(t, { fresh: true, workflows });
    writeFileSync(path.join(host.root, 'unfinished.json'), 'work');
    spawnSync('tar', [
      '-C',
      host.root,
      '-cf',
      path.join(host.bundle, 'workflows.tar'),
      'unfinished.json',
    ]);
    const result = host.run(input, command);
    assert.equal(result.status, 0, `${command}: ${result.stderr}`);
    assert.equal(host.calls().match(/ create$/gm)?.length, 1, command);
    if (command === 'recover') assert.ok(existsSync(path.join(workflows, 'unfinished.json')));
  }
});

onLinux('unfinished work in the copy that has no place here stops the restore', (t) => {
  const host = machine(t);
  spawnSync('tar', ['-C', host.etc, '-cf', path.join(host.bundle, 'workflows.tar'), 'host.env']);
  const result = host.run(KEY, 'recover');
  assert.equal(result.status, 1);
  assert.match(result.stderr, /unfinished work/);
  assert.ok(!host.shut());
  assert.doesNotMatch(host.calls(), /stop web scheduler/);
});

onLinux('the test of a backup reads the key before anything else can', (t) => {
  const host = machine(t);
  const result = host.run(KEY, 'restore-test');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(host.identities(), KEY);
  assert.match(host.calls(), /backup-store\.mjs get /);
  assert.match(result.stdout, /opened with your key and restored/);
});

test('no command that asks the database waits for standard input by accident', () => {
  const script = readFileSync(path.join(HERE, 'host.sh'), 'utf8').split('\n');
  const open = script.filter(
    (line) =>
      /(?:^|[\s(|])agi_db /.test(line) &&
      !/<\/dev\/null|<<'?SQL|\|\s*agi_db |^agi_db\(\)|^\s*#/.test(line),
  );
  assert.deepEqual(open, []);
});

onLinux('deleted people who cannot be marked again stop the restore', (t) => {
  for (const again of ['echo refused >&2; exit 1', 'echo 0', '']) {
    const host = machine(t, { again });
    const result = host.run(KEY, 'recover');
    assert.equal(result.status, 1, again);
    assert.match(result.stderr, /could not be marked/);
    assert.ok(!host.shut());
    assert.doesNotMatch(host.calls(), /stop web scheduler|stop agi-tunnel|RENAME/);
  }
});

onLinux('while a restore is open the list of deleted accounts is not made from it', (t) => {
  const host = machine(t);
  assert.equal(host.run(KEY, 'recover').status, 0);
  const saved = () => host.calls().match(/erasures\.mjs save/g)?.length ?? 0;
  const before = saved();
  assert.equal(host.run('', 'remember-erasures').status, 0);
  assert.equal(saved(), before);
});

onLinux('two that use the same folder never run at once', async (t) => {
  const host = machine(t);
  const lock = path.join(host.state, 'backup.lock');
  const hold = 'exec 9>"$1"; flock 9; echo held; exec sleep 60';
  const holder = spawn('bash', ['-c', hold, 'holder', lock]);
  t.after(() => holder.kill('SIGKILL'));
  await new Promise((resolve) => holder.stdout.once('data', resolve));
  const inside = path.join(host.state, 'work/database.dump');
  writeFileSync(inside, 'of the other');
  for (const [input, command] of [
    [KEY, 'recover'],
    [KEY, 'restore-test'],
    ["PGHOST='old'\n", 'take-over'],
    ["PGHOST='old'\n", 'hand-back'],
    ['', 'backup'],
  ]) {
    const result = host.run(input, command);
    assert.equal(result.status, 1, command);
    assert.match(result.stderr, /running/, command);
    assert.equal(readFileSync(inside, 'utf8'), 'of the other', command);
  }
  assert.doesNotMatch(host.calls(), /stop web scheduler|agi-db/);
  // Looking at the machine while a backup runs keeps out of that folder too.
  assert.match(host.run('', 'status').stdout, /The product: well/);
  assert.deepEqual(readdirSync(path.join(host.state, 'work')), ['database.dump']);
});

onLinux('after a restore nobody is told that an old version still runs', (t) => {
  const host = machine(t);
  mkdirSync(path.join(host.release, 'apps/web/db/neon'), { recursive: true });
  writeFileSync(path.join(host.release, 'apps/web/db/neon/0002_later.sql'), 'select 2;\n');
  assert.match(host.run('', 'activate', host.commit).stderr, /the old version still runs/);
  const restored = host.run(KEY, 'recover');
  assert.equal(restored.status, 0, restored.stderr);
  assert.match(restored.stdout, new RegExp(`ran version ${host.commit}`));
  const refused = host.run('', 'activate', host.commit).stderr;
  assert.doesNotMatch(refused, /still runs/);
  assert.match(refused, new RegExp(`live\\.sh migrate ${host.commit}`));
});

onLinux('a clean-up of old workflow files that fails does not stop the backup', (t) => {
  const workflows = mkdtempSync(path.join(tmpdir(), 'agi-workflows-'));
  t.after(() => rmSync(workflows, { recursive: true, force: true }));
  const host = machine(t, { workflows, prune: 1 });
  const result = host.run('', 'backup');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Old workflow files could not be cleaned/);
  assert.match(host.calls(), /backup-store\.mjs put/);
});

onLinux('a copy to Neon that fails opens the product here again', (t) => {
  const host = machine(t, { elsewhere: 1 });
  const failed = host.run("PGHOST='new'\n", 'hand-back', 'agiworkforce_back');
  assert.equal(failed.status, 1);
  assert.match(failed.stdout, /runs here again/);
  assert.match(host.running(), /^web$/m);
  const good = machine(t);
  assert.equal(good.run("PGHOST='new'\n", 'hand-back', 'agiworkforce_back').status, 0);
  assert.doesNotMatch(good.running(), /^web$/m);
});

onLinux('the last backup of a move is made with visitors and scheduled jobs out', (t) => {
  const host = machine(t);
  const quiet = host.run('', 'quiet');
  assert.equal(quiet.status, 0, quiet.stderr);
  assert.match(host.calls(), / stop gateway scheduler web$/m);
  assert.equal(host.run('', 'backup').status, 0);
});

onLinux('a new machine takes the settings of the app out of a stored backup', (t) => {
  const settings =
    "CLERK_SECRET_KEY='from-backup'\nNEXT_PUBLIC_A='1'\nSTRIPE_CHECKOUT_ENABLED='true'\n";
  const host = machine(t, { settings });
  assert.match(host.run(`${KEY}\nbundle`, 'settings-from-backup').stderr, /already runs/);
  host.forget();
  rmSync(path.join(host.etc, 'web.imported.env'));
  const result = host.run(`${KEY}\nbundle`, 'settings-from-backup');
  assert.equal(result.status, 0, result.stderr);
  assert.equal(host.identities(), KEY);
  assert.equal(readFileSync(path.join(host.etc, 'web.imported.env'), 'utf8'), settings);
  assert.equal(result.stdout, "NEXT_PUBLIC_A='1'\n");
  assert.match(result.stderr, new RegExp(`2027-01-05T02:35:00Z.*${host.commit}`));
  assert.doesNotMatch(result.stdout + result.stderr, /from-backup/);
  assert.deepEqual(readdirSync(path.join(host.state, 'work')), []);
});

test('each nightly copy is restored on the server before it is encrypted and sent away', () => {
  const host = readFileSync(new URL('./host.sh', import.meta.url), 'utf8');
  assert.match(host, /OnCalendar=\*-\*-\* 02:35:00 UTC/);
  const backup = host.slice(host.indexOf('\nbackup() {'), host.indexOf('\nfetch_backup() {'));
  const steps = [
    'agi-db dump /work/database.dump',
    'agi-db restore /work/database.dump agi_restore_check',
    'age --encrypt',
    'store put',
  ].map((step) => backup.indexOf(step));
  assert.ok(steps[0] > -1, 'the nightly copy is made');
  assert.deepEqual(
    steps,
    [...steps].sort((a, b) => a - b),
    'copy, restore, encrypt, send, in that order',
  );
});
