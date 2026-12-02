"""Read-only SQL against the local app database, for the app-tier eval scripts.

APP_TIER_DATABASE_URL names the database, for example
postgresql://user:password@127.0.0.1:5432/agiworkforce_dev. A URL whose host is not localhost,
127.0.0.1 or ::1 is refused. psql is the fixed program: the URL reaches it only through libpq
environment variables, each statement runs in a read-only transaction under a statement timeout,
and values are bound as psql variables (written :'name' in the SQL) rather than formatted into it.
"""
import os
import re
import subprocess
from urllib.parse import unquote, urlsplit

LOCAL_HOSTS = {'localhost', '127.0.0.1', '::1'}
SEPARATOR = '\x1f'
PSQL_TIMEOUT_S = 60
VARIABLE = re.compile(r'^[a-z][a-z0-9_]*$')


def connection_env():
    parts = urlsplit(os.environ.get('APP_TIER_DATABASE_URL', ''))
    if parts.scheme not in ('postgres', 'postgresql') or parts.hostname not in LOCAL_HOSTS:
        raise SystemExit('APP_TIER_DATABASE_URL must be a postgresql:// URL on localhost, 127.0.0.1 or ::1')
    env = {key: value for key, value in os.environ.items() if not key.startswith('PG')}
    env.update(PGHOST=parts.hostname, PGPORT=str(parts.port or 5432), PGDATABASE=unquote(parts.path.lstrip('/')),
               PGCONNECT_TIMEOUT='10', PGAPPNAME='app-tier-eval',
               PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=30000')
    if parts.username:
        env['PGUSER'] = unquote(parts.username)
    if parts.password:
        env['PGPASSWORD'] = unquote(parts.password)
    return env


def query(sql, **values):
    """Run one statement and return its rows as lists of strings."""
    for name in values:
        if not VARIABLE.match(name):
            raise ValueError(f'invalid psql variable name {name!r}')
    result = subprocess.run(
        ['psql', '--no-psqlrc', '--quiet', '--no-align', '--tuples-only', '--field-separator=' + SEPARATOR,
         '--set=ON_ERROR_STOP=1', *(f'--set={name}={value}' for name, value in values.items())],
        input=sql, capture_output=True, text=True, env=connection_env(), timeout=PSQL_TIMEOUT_S)
    if result.returncode != 0:
        raise RuntimeError(f'psql failed: {result.stderr.strip()[:500]}')
    return [line.split(SEPARATOR) for line in result.stdout.splitlines()]
