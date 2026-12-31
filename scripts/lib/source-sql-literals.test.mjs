import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceLiterals, sqlLiterals } from './source-sql-literals.mjs';

test('keeps only SQL, in source order, with the place each literal opens', () => {
  const source =
    'const a = `select 1 from user_projects where id = $1`;\n' +
    'const b = `not sql at all`;\n' +
    "const c = 'delete from web_messages where id = $1';\n";
  const statements = sqlLiterals(source);
  assert.deepEqual(
    statements.map((statement) => statement.sql),
    ['select 1 from user_projects where id = $1', 'delete from web_messages where id = $1'],
  );
  assert.equal(source[statements[0].index], '`');
});

test('a sentence that says "from" never hides the statement after it', () => {
  const source = [
    'const key = `purge:${id}`;',
    "const notice = 'Text is not extracted from images, so only the name is read.';",
    'const rows = db.query(`select id from project_knowledge_files where project_id = $1`);',
  ].join('\n');
  assert.deepEqual(
    sqlLiterals(source).map((statement) => statement.sql),
    ['select id from project_knowledge_files where project_id = $1'],
  );
});

test('reads a statement whole, also with templates nested in it', () => {
  const sql =
    'select * from web_messages where ${ids.map((id) => `id = ${id}`).join(` or `)} and user_id = $1';
  assert.equal(sqlLiterals(`db.query(\`${sql}\`);`)[0].sql, sql);
});

test('returns every literal for a guard that applies its own filter', () => {
  const source = "// a `stray mark\nconst a = 'one';\nconst b = `two ${a}`;";
  assert.deepEqual(
    sourceLiterals(source).map((literal) => literal.text),
    ['one', 'two ${a}'],
  );
});
