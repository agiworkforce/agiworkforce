// What we promise about old data: a backup is gone after 35 days, and nobody who deleted their
// account comes back with a restored one.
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
  rmSync,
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
  // Room for two copies, so each night one that is still locked has to go.
  const { backups, night, lines, stored, age } = nights({ lockedDays: 7, maxBytes: 20 });
  for (let count = 0; count < 60; count += 1) {
    assert.equal((await night()).kept, Math.min(count + 1, 2));
    assert.ok((await age()) <= 8, `night ${count}`);
  }
  assert.ok(lines.some((line) => /locked; tried again/.test(line)));
  assert.ok(stored().length <= 8);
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

/** A machine whose docker, tunnel and backups are stand-ins; `left` is what still-there answers. */
function machine(
  t,
  { left = [2, 1, 0], match = 'erased|user_gone|', list = 0, check = 'echo looked', put = 0 } = {},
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
  const bundle = path.join(root, 'bundle');
  mkdirSync(bundle);
  for (const [name, content] of Object.entries({
    'database.dump': 'd',
    'database.dump.manifest': 'm',
    'web.imported.env': "CLERK_SECRET_KEY='from-backup'\n",
    'erasure-key': 'k'.repeat(64),
    made: '2027-01-05T02:35:00Z\n',
  }))
    writeFileSync(path.join(bundle, name), content);
  spawnSync('tar', ['-cf', path.join(bundle, 'workflows.tar'), '--files-from', '/dev/null']);
  const log = path.join(root, 'calls.log');
  const stub = (name, body = '') => {
    writeFileSync(path.join(bin, name), `#!/bin/bash\necho "${name} $*" >>"${log}"\n${body}\n`);
    chmodSync(path.join(bin, name), 0o755);
  };
  stub(
    'docker',
    [
      'case "$*" in',
      `  *"agi-db still-there"*) head -1 "${root}/left"; sed 1d "${root}/left" >"${root}/next"; mv "${root}/next" "${root}/left" ;;`,
      '  *"agi-db accounts"*) echo "account|user_gone" ;;',
      `  *"erasures.mjs match"*) cat >/dev/null; [ ${list} = 0 ] || exit 1; echo "${match}" ;;`,
      `  *"agi-db erase-again"*) cat >>"${root}/marked"; echo 1 ;;`,
      '  *"volume inspect"*) exit 1 ;;',
      `  *"agi-db dump"*) touch "${state}/work/database.dump" "${state}/work/database.dump.manifest" ;;`,
      `  *"SELECT datname"*) echo agiworkforce_before_20200101000000; echo "agiworkforce_before_$(date -u +%Y%m%d%H%M%S)" ;;`,
      `  *"backup-store.mjs check"*) ${check} ;;`,
      `  *"backup-store.mjs put"*) exit ${put} ;;`,
      '  *) cat >/dev/null ;;',
      'esac',
    ].join('\n'),
  );
  for (const name of ['chown', 'install', 'systemctl', 'sleep']) stub(name);
  // The script runs on a Linux server. On a developer's Mac these are missing or differ.
  if (process.platform === 'darwin') {
    stub('flock');
    stub(
      'date',
      '[ "$2" = -d ] || exec /bin/date "$@"; exec /bin/date -j -u -f %Y%m%d%H%M%S "${3}000000" "$4"',
    );
    stub('awk', 'case "$*" in */proc/meminfo) echo 16000 ;; *) exec /usr/bin/awk "$@" ;; esac');
  }
  stub('age', `case "$*" in *--decrypt*) tar -C "${bundle}" -cf - . ;; *) cat >/dev/null ;; esac`);
  stub(
    'curl',
    `while [ $# -gt 0 ]; do [ "$1" = -o ] && echo "${commit}" >"$2"; shift; done; printf 200`,
  );
  return {
    etc,
    marked: () => (existsSync(`${root}/marked`) ? readFileSync(`${root}/marked`, 'utf8') : ''),
    shut: () => existsSync(path.join(state, 'closed')),
    calls: () => readFileSync(log, 'utf8'),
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
        },
      }),
  };
}
const KEY = 'AGE-SECRET-KEY-1TEST\n';

test('after a restore the door opens only when the deleted accounts are deleted again', (t) => {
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

test('an account that will not go keeps the product shut', (t) => {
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

test('a restore that cannot learn who was deleted changes nothing', (t) => {
  const host = machine(t, { list: 1 });
  assert.equal(host.run(KEY, 'recover').status, 1);
  assert.ok(!host.shut());
  assert.doesNotMatch(host.calls(), /stop web scheduler|stop agi-tunnel/);
  assert.match(readFileSync(path.join(host.etc, 'web.imported.env'), 'utf8'), /'old'/);
});

test('looking by hand needs a written reason first', (t) => {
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

test('a database that a restore replaced is dropped after a week, not before', (t) => {
  const host = machine(t);
  const result = host.run('', 'backup');
  assert.equal(result.status, 0, result.stderr);
  const dropped = host.calls().match(/DROP DATABASE "[^"]+"/g);
  assert.deepEqual(dropped, ['DROP DATABASE "agiworkforce_before_20200101000000"']);
});

test('an earlier copy than the newest can be put back by its name', (t) => {
  const host = machine(t);
  const name = 'backups/2027-01-05T02-35-00-000Z.tar.age';
  assert.equal(host.run(KEY, 'recover', name).status, 0);
  assert.ok(host.calls().includes(`backup-store.mjs get /outbox/bundle.age ${name}`));
});

test('a backup that a person must look at is stored, and the alarm is left to ring', (t) => {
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

test('the machine passes on what the store says about its copies', (t) => {
  assert.match(machine(t).run('', 'status').stdout, /looked/);
  const silent = machine(t, { check: 'exit 1' }).run('', 'status').stdout;
  assert.match(silent, /Oldest backup: the store did not answer/);
  assert.match(silent, /Deleted accounts: not written down in the last two hours/);
});
