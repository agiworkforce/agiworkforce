#!/bin/bash
# First start only: the two roles the app expects, and an empty database it owns.
# The app's own login passes row level security, as the owner role does on Neon; every request for a
# person drops to app_rls, which does not (apps/web/db/neon/0037_rls_user_isolation.sql).
set -euo pipefail
password=$(cat /run/agi/app-password)
printf '%s' "$password" | grep -Eq '^[A-Za-z0-9]{32,}$'
psql -v ON_ERROR_STOP=1 -q --username postgres <<SQL
CREATE ROLE agi_app LOGIN BYPASSRLS NOSUPERUSER NOCREATEDB NOCREATEROLE PASSWORD '$password';
CREATE ROLE app_rls NOLOGIN NOBYPASSRLS;
GRANT app_rls TO agi_app;
CREATE DATABASE agiworkforce OWNER agi_app;
SQL
psql -v ON_ERROR_STOP=1 -q --username postgres --dbname agiworkforce <<SQL
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS vector;
SQL
