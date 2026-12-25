// Moves a small database with the real tools. Needs a PostgreSQL server it may create databases on:
//   PGHOST=127.0.0.1 PGUSER=postgres AGI_SELF_HOST_DATABASE_TEST=1 node --test infrastructure/self-host/db.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

test(
  'a database arrives the same, with its rights, and a changed copy is refused',
  { skip },
  (t) => {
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
    sql(`CREATE DATABASE ${SOURCE} OWNER agi_test_owner`);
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
     CREATE TRIGGER touched BEFORE UPDATE ON notes FOR EACH ROW EXECUTE FUNCTION touch();`,
      SOURCE,
    );
    const dumped = run('bash', [SCRIPT, 'dump', file], SOURCE);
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
