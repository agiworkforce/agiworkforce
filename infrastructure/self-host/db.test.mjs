// Moves a small database with the real tools. Needs a PostgreSQL server it may create databases on:
//   PGHOST=127.0.0.1 PGUSER=postgres AGI_SELF_HOST_DATABASE_TEST=1 node --test infrastructure/self-host/db.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import process from 'node:process';
import test from 'node:test';
import { fileURLToPath, URL } from 'node:url';

const SCRIPT = fileURLToPath(new URL('./db.sh', import.meta.url));
const SOURCE = `agi_move_source_${process.pid}`;
const COPY = `agi_move_copy_${process.pid}`;
const skip = !process.env.AGI_SELF_HOST_DATABASE_TEST;

const run = (command, args, database = 'postgres', extra = {}) =>
  spawnSync(command, args, {
    encoding: 'utf8',
    env: { ...process.env, PGDATABASE: database, ...extra },
  });
const sql = (text, database) => {
  const result = run('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', text], database);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
};

test('the login of the relay opens its own table and nothing else', { skip }, (t) => {
  const database = `agi_relay_${process.pid}`;
  const secret = 'r'.repeat(64);
  const host = fileURLToPath(new URL('./host.sh', import.meta.url));
  t.after(() => {
    sql(`DROP DATABASE IF EXISTS ${database}`);
    sql('DROP ROLE IF EXISTS agi_relay');
  });
  sql(`CREATE DATABASE ${database}`);
  sql(
    `CREATE TABLE signaling_sessions (code text primary key);
     ALTER TABLE signaling_sessions ENABLE ROW LEVEL SECURITY;
     ALTER TABLE signaling_sessions FORCE ROW LEVEL SECURITY;
     CREATE TABLE profiles (id text); INSERT INTO profiles VALUES ('somebody');`,
    database,
  );
  const text = run('bash', ['-c', 'source "$1"; relay_login "$2"', 'test', host, secret]).stdout;
  // Each update runs it again, also after a restore made the role without a login.
  for (const before of ['SELECT 1', 'ALTER ROLE agi_relay NOLOGIN NOBYPASSRLS']) {
    if (before !== 'SELECT 1') sql(before);
    sql(text, database);
  }
  const relay = (statement) =>
    run('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', '-c', statement], database, {
      PGUSER: 'agi_relay',
      PGPASSWORD: secret,
    });
  for (const statement of [
    "INSERT INTO signaling_sessions VALUES ('a')",
    "UPDATE signaling_sessions SET code = 'b'",
    'SELECT code FROM signaling_sessions',
    'DELETE FROM signaling_sessions',
  ]) {
    const allowed = relay(statement);
    assert.equal(allowed.status, 0, allowed.stderr);
    if (statement.startsWith('SELECT')) assert.equal(allowed.stdout, 'b\n');
  }
  for (const statement of [
    'SELECT * FROM profiles',
    "INSERT INTO profiles VALUES ('x')",
    'DROP TABLE signaling_sessions',
    'CREATE TABLE mine (id int)',
  ])
    assert.match(relay(statement).stderr, /permission denied|must be owner/, statement);
});

test(
  'a look after a power cut finds an index that misses a row, and mends the search',
  { skip },
  (t) => {
    const database = `agi_look_${process.pid}`;
    const host = fileURLToPath(new URL('./host.sh', import.meta.url));
    t.after(() => sql(`DROP DATABASE IF EXISTS ${database}`));
    sql(`CREATE DATABASE ${database}`);
    sql(
      `CREATE EXTENSION pg_trgm; CREATE TABLE notes (id int primary key, body text);
     CREATE INDEX notes_search ON notes USING gin (body gin_trgm_ops);
     INSERT INTO notes SELECT n, 'row ' || n FROM generate_series(1, 500) n`,
      database,
    );
    // A row the named index never heard of, as a write that a power cut lost leaves it.
    const lose = (index, id) =>
      sql(
        `UPDATE pg_index SET indisready = false WHERE indexrelid = '${index}'::regclass;
       INSERT INTO notes VALUES (${id}, 'treasure ${id}');
       UPDATE pg_index SET indisready = true WHERE indexrelid = '${index}'::regclass`,
        database,
      );
    const look = () =>
      run('bash', [
        '-c',
        `source "$1"; DATABASE=$2
       wait_for_database() { :; }
       have_folder() { :; }
       agi_db() { while [ "$1" = -e ]; do export "$2"; shift 2; done; shift; "$@"; }
       check_data`,
        'test',
        host,
        database,
      ]);
    const search = () =>
      sql(
        "SET enable_seqscan = off; SELECT count(*) FROM notes WHERE body LIKE '%treasure%'",
        database,
      );
    lose('notes_search', 501);
    assert.equal(search(), '0');
    // What an earlier attempt that broke off leaves behind.
    sql(
      `CREATE INDEX notes_search_ccnew ON notes USING gin (body gin_trgm_ops);
     UPDATE pg_index SET indisvalid = false WHERE indexrelid = 'notes_search_ccnew'::regclass`,
      database,
    );
    const mended = look();
    assert.equal(mended.status, 0, mended.stderr + mended.stdout);
    assert.equal(search(), '1');
    assert.equal(sql("SELECT count(*) FROM pg_indexes WHERE tablename = 'notes'", database), '2');
    lose('notes_pkey', 502);
    const damaged = look();
    assert.equal(damaged.status, 1);
    assert.match(damaged.stdout, /^btree index .*notes_pkey/m);
    assert.match(damaged.stderr, /is damaged/);
    assert.equal(sql("SELECT count(*) FROM pg_extension WHERE extname = 'amcheck'", database), '0');
  },
);

const OFFICE = '00000000-0000-4000-8000-000000000001';
const HELD = '00000000-0000-4000-8000-000000000002';

test(
  'a database arrives the same, with its rights, and a changed copy is refused',
  { skip },
  (t) => {
    // db.sh runs in the database container, whose bash knows coproc. The bash of macOS, 3.2, does not.
    const bash = spawnSync('bash', ['-c', 'printf %s "${BASH_VERSINFO[0]}"'], { encoding: 'utf8' });
    assert.ok(
      Number(bash.stdout) >= 4,
      `bash ${bash.stdout} has no coproc: put a newer bash first in PATH or run this on Linux`,
    );
    const folder = mkdtempSync(path.join(tmpdir(), 'agi-move-'));
    const file = path.join(folder, 'database.dump');
    t.after(() => {
      for (const name of [SOURCE, COPY]) sql(`DROP DATABASE IF EXISTS ${name}`);
      for (const role of ['agi_test_owner', 'agi_test_app', 'agi_test_reader'])
        sql(`DROP ROLE IF EXISTS ${role}`);
      rmSync(folder, { recursive: true, force: true });
    });
    sql(
      'CREATE ROLE agi_test_owner LOGIN BYPASSRLS; CREATE ROLE agi_test_reader NOLOGIN; CREATE ROLE agi_test_app LOGIN BYPASSRLS; GRANT agi_test_reader TO agi_test_app',
    );
    // The two homes may sort text differently: these two functions change places between C and English.
    sql(
      `CREATE DATABASE ${SOURCE} OWNER agi_test_owner TEMPLATE template0 LC_COLLATE 'C' LC_CTYPE 'C'`,
    );
    sql(
      `CREATE EXTENSION pg_trgm;
     SET ROLE agi_test_owner;
     CREATE TABLE schema_migrations (sequence int primary key, filename text, checksum text);
     INSERT INTO schema_migrations VALUES (1, '0001_first.sql', repeat('a', 64));
     CREATE TABLE notes (id serial primary key, owner text not null, body text, at timestamptz default now());
     CREATE INDEX ON notes USING gin (body gin_trgm_ops);
     INSERT INTO notes (owner, body) SELECT 'u' || n % 3, 'row ' || n FROM generate_series(1, 500) n;
     ALTER TABLE notes ENABLE ROW LEVEL SECURITY; ALTER TABLE notes FORCE ROW LEVEL SECURITY;
     CREATE POLICY mine ON notes TO agi_test_reader USING (owner = current_setting('app.person', true));
     GRANT SELECT ON notes TO agi_test_reader;
     ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO agi_test_reader;
     CREATE FUNCTION touch() RETURNS trigger LANGUAGE plpgsql AS 'BEGIN NEW.at = now(); RETURN NEW; END';
     CREATE TRIGGER touched BEFORE UPDATE ON notes FOR EACH ROW EXECUTE FUNCTION touch();
     CREATE FUNCTION read_note(text) RETURNS text LANGUAGE sql AS 'SELECT $1';
     CREATE FUNCTION read_note_all() RETURNS int LANGUAGE sql AS 'SELECT 1';`,
      SOURCE,
    );
    // Neon ends a session that waits inside a transaction, here far sooner than a slow copy takes.
    sql(`ALTER DATABASE ${SOURCE} SET idle_in_transaction_session_timeout = '500ms'`);
    const slow = path.join(folder, 'pg_dump');
    writeFileSync(slow, '#!/bin/bash\nsleep 2\nPATH=${PATH#*:} exec pg_dump "$@"\n');
    chmodSync(slow, 0o755);
    const dumped = run('bash', [SCRIPT, 'dump', file], SOURCE, {
      PATH: `${folder}:${process.env.PATH}`,
    });
    assert.equal(dumped.status, 0, dumped.stderr);

    const restore = () =>
      run('bash', [SCRIPT, 'restore', file, COPY], 'postgres', { AGI_DB_OWNER: 'agi_test_app' });
    const restored = restore();
    assert.equal(restored.status, 0, restored.stderr);
    assert.match(restored.stdout, /Same: 2 tables, 501 rows, 1 migrations/);
    assert.equal(
      sql("SELECT tableowner FROM pg_tables WHERE tablename = 'notes'", COPY),
      'agi_test_app',
    );
    const visible = "SET ROLE agi_test_reader; SET app.person = 'u1'; SELECT count(*) FROM notes";
    assert.equal(sql(visible, COPY), sql(visible, SOURCE));
    assert.notEqual(sql(visible, COPY), '500');
    // A table a later migration adds must be readable for people too.
    sql('SET ROLE agi_test_app; CREATE TABLE later (id int)', COPY);
    assert.equal(
      sql("SELECT has_table_privilege('agi_test_reader', 'later', 'SELECT')", COPY),
      't',
    );
    assert.match(run('bash', [SCRIPT, 'ledger'], COPY).stdout, /^0001_first\.sql a{64}$/m);

    // Whoever deleted their account since the copy is marked again in the restored database.
    sql(
      `CREATE TABLE profiles (id text primary key, deletion_scheduled_for timestamptz, deletion_requested_at timestamptz);
     CREATE TABLE erasure_tombstones (user_id text primary key, last_swept_at timestamptz not null default now(), erased_at timestamptz);
     CREATE TABLE organizations (id uuid primary key, deletion_scheduled_for timestamptz, deletion_requested_at timestamptz);
     CREATE TABLE legal_holds (organization_id uuid, released_at timestamptz);
     INSERT INTO organizations VALUES ('${OFFICE}', null), ('${HELD}', '2026-01-01Z');
     INSERT INTO legal_holds VALUES ('${HELD}', null);
     INSERT INTO profiles VALUES ('back', null), ('leaving', null), ('stays', null), ('already', '2027-01-05Z');
     INSERT INTO erasure_tombstones VALUES ('gone', now(), '2026-12-01Z'), ('back', now(), '2026-12-02Z'), ('open', now(), null)`,
      COPY,
    );
    const agiDb = (command, input) =>
      spawnSync('bash', [SCRIPT, command], {
        encoding: 'utf8',
        input,
        env: { ...process.env, PGDATABASE: COPY },
      });
    assert.deepEqual(agiDb('erased').stdout.trim().split('\n').sort(), [
      `account|${OFFICE}|`,
      'account|back|',
      'account|leaving|',
      'account|stays|',
      `due|${HELD}|2026-01-01T00:00:00Z`,
      'due|already|2027-01-05T00:00:00Z',
      'erased|back|2026-12-02T00:00:00Z',
      'erased|gone|2026-12-01T00:00:00Z',
      'erased|open|',
    ]);
    assert.equal(agiDb('accounts').stdout.trim().split('\n').length, 6);
    const marked = agiDb(
      'erase-again',
      `erased|back|\ndue|leaving|2027-02-01T00:00:00Z\ndue|${OFFICE}|2026-01-01T00:00:00Z\n`,
    );
    assert.equal(marked.stdout.trim(), '3', marked.stderr);
    assert.equal(agiDb('still-there').stdout.trim(), '2');
    assert.equal(
      sql("SELECT erased_at IS NULL FROM erasure_tombstones WHERE user_id = 'back'", COPY),
      't',
    );
    assert.equal(
      sql('SELECT count(*) FROM profiles WHERE deletion_scheduled_for IS NOT NULL', COPY),
      '2',
    );

    assert.match(restore().stderr, /exists already/);
    sql(`DROP DATABASE ${COPY}`);
    const described = readFileSync(`${file}.manifest`, 'utf8');
    assert.match(described, /^table\|public\.notes\|500\|/m);
    writeFileSync(`${file}.manifest`, described.replace('public.notes|500|', 'public.notes|501|'));
    const refused = restore();
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /not the same as the original/);
  },
);
