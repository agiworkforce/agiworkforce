#!/bin/bash
# Copies a database exactly, and proves it. Runs inside the postgres container (agi-db), which has
# the matching pg_dump. The connection comes from the PG* variables, never from the command line.
#
#   agi-db dump <file>             one consistent copy, and <file>.manifest that describes it
#   agi-db restore <file> <name>   into a new database <name>, then compared with the manifest
#   agi-db manifest                what the connected database holds
#   agi-db ledger                  the applied migrations with their checksums
#   agi-db erased | accounts       whose account is deleted, will be, or stays; every account there is
#   agi-db erase-again             lines of `erasures.mjs match`: marks those accounts for deletion
#   agi-db still-there             how many deleted accounts still have data
set -euo pipefail

OWNER=${AGI_DB_OWNER:-agi_app}
# Neon's own extensions stay behind. Default grants name the old owner, so restore() sets them anew.
NOT_MOVED='^[0-9]+; .* (COMMENT - EXTENSION |EXTENSION - (neon|neon_utils)( |$)|DEFAULT ACL )'

fail() {
  printf 'Stopped: %s\n' "$*" >&2
  exit 1
}
sql() { psql -X -q -At -v ON_ERROR_STOP=1 "$@"; }

# Sorted by plain bytes: the two homes may sort text by different languages.
manifest_sql() {
  cat <<'SQL'
SET timezone = 'UTC'; SET datestyle = 'ISO, MDY'; SET intervalstyle = 'postgres';
SET extra_float_digits = 1; SET bytea_output = 'hex'; SET search_path = pg_catalog;
SET statement_timeout = 0;
CREATE TEMP VIEW own AS
  SELECT c.oid, c.relname, c.relkind, c.relacl, c.relowner, c.relrowsecurity, c.relforcerowsecurity,
         quote_ident(n.nspname) || '.' || quote_ident(c.relname) AS name
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
   WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname <> 'information_schema'
     AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = c.oid AND d.deptype = 'e');
CREATE TEMP VIEW own_functions AS
  SELECT p.oid, p.proacl, p.proowner FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname NOT LIKE 'pg\_%' AND n.nspname <> 'information_schema' AND p.prokind IN ('f', 'p')
     AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e');
CREATE TEMP VIEW grants AS
  SELECT name AS object, (aclexplode(relacl)).*, relowner AS owner FROM own
  UNION ALL
  SELECT oid::regprocedure::text, (aclexplode(proacl)).*, proowner FROM own_functions
  UNION ALL
  SELECT nspname, (aclexplode(nspacl)).*, nspowner FROM pg_namespace WHERE nspname = 'public';
SELECT 'role|' || rolname FROM pg_roles
 WHERE oid IN (SELECT grantee FROM grants WHERE grantee NOT IN (0, owner)
               UNION SELECT unnest(polroles) FROM pg_policy)
   AND rolname NOT LIKE 'pg\_%' AND NOT rolsuper ORDER BY rolname;
SELECT 'extension|' || extname FROM pg_extension
 WHERE extname NOT IN ('plpgsql', 'neon', 'neon_utils', 'pg_stat_statements') ORDER BY extname;
SELECT format('default|%s|%s|%s|%s', CASE defaclobjtype WHEN 'r' THEN 'TABLES' WHEN 'S' THEN 'SEQUENCES' WHEN 'f' THEN 'FUNCTIONS' WHEN 'T' THEN 'TYPES' END,
              nspname, rolname, string_agg(privilege_type, ', ' ORDER BY privilege_type))
  FROM (SELECT defaclobjtype, nspname, (aclexplode(defaclacl)).* FROM pg_default_acl
          JOIN pg_namespace n ON n.oid = defaclnamespace
         WHERE defaclrole = (SELECT relowner FROM own WHERE name = 'public.schema_migrations')) granted
  JOIN pg_roles ON pg_roles.oid = grantee
 GROUP BY defaclobjtype, nspname, rolname ORDER BY defaclobjtype, nspname, rolname;
SELECT 'indexes|' || count(*) FROM own WHERE relkind IN ('i', 'I');
SELECT 'constraints|' || count(*) FROM pg_constraint WHERE conrelid IN (SELECT oid FROM own);
SELECT 'triggers|' || count(*) FROM pg_trigger WHERE NOT tgisinternal AND tgrelid IN (SELECT oid FROM own);
SELECT 'functions|' || count(*) || '|' || md5(coalesce(string_agg(pg_get_functiondef(oid), '' ORDER BY oid::regprocedure::text COLLATE "C"), ''))
  FROM own_functions;
SELECT 'row security|' || count(*) FILTER (WHERE relrowsecurity) || '|' || count(*) FILTER (WHERE relforcerowsecurity) FROM own;
SELECT 'policies|' || count(*) || '|' || md5(coalesce(string_agg(
         polrelid::regclass::text || polname::text || polcmd::text || polpermissive::text
         || coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), ''),
         '' ORDER BY polrelid::regclass::text COLLATE "C", polname), '')) FROM pg_policy;
SELECT 'grants|app_rls|' || count(*) || '|' || md5(coalesce(string_agg(object || privilege_type, '' ORDER BY object COLLATE "C", privilege_type), ''))
  FROM grants WHERE grantee = (SELECT oid FROM pg_roles WHERE rolname = 'app_rls');
SELECT 'grants|everyone|' || count(*) || '|' || md5(coalesce(string_agg(object || privilege_type, '' ORDER BY object COLLATE "C", privilege_type), ''))
  FROM grants WHERE grantee = 0;
SELECT format('SELECT ''table|%s|'' || count(*) || ''|'' || coalesce(sum((''x'' || substr(md5(agi_row::text), 1, 12))::bit(48)::bigint), 0) FROM ONLY %s agi_row', replace(name, '''', ''''''), name)
  FROM own WHERE relkind = 'r' ORDER BY name COLLATE "C" \gexec
SQL
}

manifest() {
  { [ -z "${1:-}" ] || printf "BEGIN ISOLATION LEVEL REPEATABLE READ;\nSET TRANSACTION SNAPSHOT '%s';\n" "$1"
    manifest_sql
    [ -z "${1:-}" ] || printf 'COMMIT;\n'
  } | sql
}

# pg_dump and the description read the same moment, so a busy database still compares equal.
dump() {
  local file="$1" snapshot
  coproc HOLD { psql -X -q -At -v ON_ERROR_STOP=1; }
  # Neon ends a session that waits inside a transaction for five minutes, and this one waits for all of
  # pg_dump.
  printf 'SET idle_in_transaction_session_timeout = 0;\nBEGIN ISOLATION LEVEL REPEATABLE READ;\nSELECT pg_export_snapshot();\n' >&"${HOLD[1]}"
  IFS= read -r -t 60 snapshot <&"${HOLD[0]}" || fail "the database did not answer."
  printf '%s' "$snapshot" | grep -Eq '^[0-9A-Fa-f-]+$' || fail "the database gave no snapshot."
  pg_dump --format=custom --compress=zstd:6 --no-owner --snapshot="$snapshot" --file="$file"
  manifest "$snapshot" >"$file.manifest"
  printf 'COMMIT;\n\\q\n' >&"${HOLD[1]}" || true
  wait "$HOLD_PID" 2>/dev/null || true
  grep -q '^table|' "$file.manifest" || fail "the copy describes no table."
}

restore() {
  local file="$1" name="$2" role kind schema privileges
  printf '%s' "$name" | grep -Eq '^[a-z][a-z0-9_]{0,50}$' || fail "$name is not a database name."
  [ -s "$file" ] && [ -s "$file.manifest" ] || fail "the copy or its description is missing."
  [ "$(sql -d postgres -c "SELECT count(*) FROM pg_database WHERE datname = '$name'")" = 0 ] ||
    fail "a database called $name exists already. Nothing was changed."
  sed -n 's/^role|//p' "$file.manifest" | while IFS= read -r role; do
    printf '%s' "$role" | grep -Eq '^[A-Za-z0-9_]+$' || fail "the copy names an unusual role."
    [ "$(sql -d postgres -c "SELECT count(*) FROM pg_roles WHERE rolname = '$role'")" = 1 ] ||
      sql -d postgres -c "CREATE ROLE \"$role\" NOLOGIN NOBYPASSRLS"
  done
  sql -d postgres -c "CREATE DATABASE $name OWNER $OWNER TEMPLATE template0"
  sed -n 's/^extension|//p' "$file.manifest" | while IFS= read -r role; do
    sql -d "$name" -c "CREATE EXTENSION IF NOT EXISTS \"$role\""
  done
  pg_restore --list "$file" | grep -Ev "$NOT_MOVED" >"$file.list"
  pg_restore --exit-on-error --no-owner --role="$OWNER" --use-list="$file.list" --dbname="$name" "$file" ||
    fail "the copy did not restore. The database $name is incomplete and nothing uses it."
  { grep '^default|' "$file.manifest" || true; } | while IFS='|' read -r _ kind schema role privileges; do
    printf '%s %s %s' "$kind" "$schema" "$role" | grep -Eq '^[A-Z]+ [a-z_]+ [A-Za-z0-9_]+$' ||
      fail "the copy has an unusual default grant."
    sql -d "$name" -c "ALTER DEFAULT PRIVILEGES FOR ROLE $OWNER IN SCHEMA $schema GRANT $privileges ON $kind TO \"$role\""
  done
  sql -d "$name" -c 'ANALYZE'
  PGDATABASE="$name" manifest >"$file.restored"
  # The owner's own role is not listed as a grantee, so compare everything but role names.
  if ! diff <(grep -v '^role|' "$file.manifest") <(grep -v '^role|' "$file.restored") >"$file.diff"; then
    head -20 "$file.diff" >&2
    fail "the restored copy is not the same as the original."
  fi
  printf 'Same: %s tables, %s rows, %s migrations.\n' "$(grep -c '^table|' "$file.restored")" \
    "$(awk -F'|' '$1 == "table" { rows += $3 } END { print rows + 0 }' "$file.restored")" \
    "$(awk -F'|' '$2 == "public.schema_migrations" { print $3 }' "$file.restored")"
}

ledger() { sql -c "SELECT filename || ' ' || checksum FROM public.schema_migrations ORDER BY sequence"; }

# People and workspaces together: neither id can be mistaken for the other.
readonly OWNERS="(SELECT id, deletion_scheduled_for AS due FROM public.profiles
                  UNION ALL SELECT id::text, deletion_scheduled_for FROM public.organizations) AS owners"
readonly STAMP="'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"'"

erased() {
  sql -c "SELECT 'erased|' || user_id || '|' || coalesce(to_char(erased_at AT TIME ZONE 'UTC', $STAMP), '') FROM public.erasure_tombstones
          UNION ALL SELECT 'account|' || id || '|' FROM $OWNERS WHERE due IS NULL
          UNION ALL SELECT 'due|' || id || '|' || to_char(due AT TIME ZONE 'UTC', $STAMP)
                      FROM $OWNERS WHERE due IS NOT NULL"
}

accounts() { sql -c "SELECT 'account|' || id FROM $OWNERS"; }

# The app's own daily jobs delete what is marked here (purge-deleted-accounts and
# purge-deleted-organizations): an open tombstone beside an account that is back means the account is
# deleted again, and a workspace whose date has passed is deleted by its date.
erase_again() {
  sql -v ON_ERROR_STOP=1 --single-transaction -c 'CREATE TEMP TABLE again (kind text, id text, due text)' \
    -c "COPY again FROM STDIN WITH (DELIMITER '|')" \
    -c "INSERT INTO public.erasure_tombstones (user_id, last_swept_at, erased_at)
        SELECT id, 'epoch', NULL FROM again WHERE kind = 'erased'
        ON CONFLICT (user_id) DO UPDATE SET erased_at = NULL, last_swept_at = 'epoch'" \
    -c "UPDATE public.profiles SET deletion_requested_at = now(), deletion_scheduled_for = again.due::timestamptz
          FROM again WHERE kind = 'due' AND profiles.id = again.id AND deletion_scheduled_for IS NULL" \
    -c "UPDATE public.organizations SET deletion_requested_at = now(), deletion_scheduled_for = again.due::timestamptz
          FROM again WHERE kind = 'due' AND organizations.id::text = again.id AND deletion_scheduled_for IS NULL" \
    -c "SELECT count(*) FROM again"
}

# A workspace under a legal hold stays, as it did before the restore.
still_there() {
  sql -c "SELECT (SELECT count(*) FROM public.profiles JOIN public.erasure_tombstones ON user_id = id)
               + (SELECT count(*) FROM public.organizations o WHERE deletion_scheduled_for <= now()
                   AND NOT EXISTS (SELECT 1 FROM public.legal_holds h WHERE h.organization_id = o.id AND h.released_at IS NULL))"
}

case "${1:-}" in
  dump) dump "$2" ;;
  restore) restore "$2" "$3" ;;
  manifest) manifest ;;
  ledger) ledger ;;
  erased) erased ;;
  accounts) accounts ;;
  erase-again) erase_again ;;
  still-there) still_there ;;
  *) sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'; exit 2 ;;
esac
