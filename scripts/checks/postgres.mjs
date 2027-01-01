// A Postgres of its own for one lane: a new cluster from the programs on this
// machine, or a container when there are none, on a free port, gone afterwards.
// It never connects to a server that was already running.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createServer } from 'node:net';
import path from 'node:path';

/** Free ports, all held open until every one is known, so none is handed out twice. */
export async function freePorts(count) {
  const servers = [];
  try {
    for (let index = 0; index < count; index += 1) {
      const server = createServer();
      await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen({ port: 0, host: '127.0.0.1' }, resolve);
      });
      servers.push(server);
    }
    return servers.map((server) => server.address().port);
  } finally {
    await Promise.all(servers.map((server) => new Promise((resolve) => server.close(resolve))));
  }
}

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 120_000,
    ...options,
  });
}

const identifier = (value) => `"${String(value).replace(/"/g, '""')}"`;

function startLocal({ service, port, folder, environment }) {
  const program = (name) => path.join(service.bin, name);
  const data = path.join(folder, 'data');
  const passwordFile = path.join(folder, 'password');
  fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  fs.writeFileSync(passwordFile, `${service.password}\n`, { mode: 0o600 });
  const env = { ...environment, PGPASSWORD: service.password };
  run(
    program('initdb'),
    [
      ['-D', data],
      ['-U', service.user],
      ['--pwfile', passwordFile],
      ['-A', 'scram-sha-256'],
      ['-E', 'UTF8'],
      ['--locale', environment.LANG],
    ].flat(),
    { env },
  );
  const stop = () => {
    try {
      run(program('pg_ctl'), ['-D', data, '-m', 'immediate', '-w', 'stop'], { env });
    } catch {
      // It never started, or it is already gone.
    }
  };
  try {
    // No socket file: its path would be longer than the system allows.
    run(
      program('pg_ctl'),
      [
        ['-D', data],
        ['-l', path.join(folder, 'server.log')],
        ['-o', `-p ${port} -c listen_addresses=localhost -c unix_socket_directories= -F`],
        ['-w', 'start'],
      ].flat(),
      { env, stdio: 'ignore' },
    );
    if (service.database !== 'postgres') {
      run(
        program('psql'),
        [
          ...['-h', 'localhost', '-p', String(port), '-U', service.user, '-d', 'postgres'],
          ...['-v', 'ON_ERROR_STOP=1', '-qc', `CREATE DATABASE ${identifier(service.database)}`],
        ],
        { env },
      );
    }
  } catch (error) {
    stop();
    throw error;
  }
  return stop;
}

async function startContainer({ service, port, name, onStop }) {
  const stop = () => {
    try {
      run('docker', ['rm', '--force', name]);
    } catch {
      // Nothing of that name runs.
    }
  };
  // Before it starts: a run that is stopped while the server comes up has to find it.
  onStop?.(stop);
  run(
    'docker',
    [
      ...['run', '--detach', '--rm', '--name', name, '--publish', `127.0.0.1:${port}:5432`],
      ...['--env', `POSTGRES_USER=${service.user}`],
      ...['--env', `POSTGRES_PASSWORD=${service.password}`],
      ...['--env', `POSTGRES_DB=${service.database}`],
      service.image,
    ],
    { timeout: 10 * 60_000 },
  );
  try {
    for (let attempt = 0; ; attempt += 1) {
      try {
        // Over TCP: the image answers on its socket before its setup has finished.
        run('docker', [
          ...['exec', name, 'pg_isready', '-h', '127.0.0.1'],
          ...['-U', service.user, '-d', service.database],
        ]);
        return stop;
      } catch (error) {
        if (attempt === 60) throw error;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  } catch (error) {
    stop();
    throw error;
  }
}

/** Starts the service and returns the function that removes it. */
export async function startPostgres({ service, port, folder, environment, name, onStop }) {
  return service.bin
    ? startLocal({ service, port, folder, environment })
    : startContainer({ service, port, name, onStop });
}
