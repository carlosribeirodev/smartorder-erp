#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const net = require('node:net');
const { execFileSync, spawnSync } = require('node:child_process');

const backendRoot = path.resolve(__dirname, '..');

function findSystemPostgresBinDir() {
  const candidates = [];
  if (fs.existsSync('/usr/lib/postgresql')) {
    for (const ver of fs.readdirSync('/usr/lib/postgresql').sort().reverse()) {
      candidates.push(path.join('/usr/lib/postgresql', ver, 'bin'));
    }
  }
  candidates.push('/usr/local/bin', '/usr/bin');
  for (const dir of candidates) {
    if (
      fs.existsSync(path.join(dir, 'initdb')) &&
      fs.existsSync(path.join(dir, 'pg_ctl')) &&
      fs.existsSync(path.join(dir, 'createdb'))
    ) {
      return dir;
    }
  }
  return null;
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

function runJestPg(testDbUrl) {
  const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
  execFileSync(npxBin, ['jest', '--config', 'jest.pg.config.js', '--runInBand'], {
    cwd: backendRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      TEST_DATABASE_URL: testDbUrl,
      DATABASE_URL: testDbUrl,
      SMARTORDER_LOCAL_LAB: 'true',
      SMARTORDER_SHARED_ENV: 'false',
    },
  });
}

async function main() {
  // 1. Se TEST_DATABASE_URL já foi fornecido pelo usuário/CI, usa diretamente (validado no teste)
  if (process.env.TEST_DATABASE_URL) {
    console.log('[test:pg] Executando suíte PostgreSQL real usando TEST_DATABASE_URL...');
    runJestPg(process.env.TEST_DATABASE_URL);
    return;
  }

  // 2. Tenta subir PostgreSQL temporário isolado com binários locais do sistema (sem Docker)
  const pgBin = findSystemPostgresBinDir();
  if (!pgBin) {
    console.error(
      '[test:pg] Defina TEST_DATABASE_URL apontando para um banco PostgreSQL isolado de teste ' +
        '(ex.: postgresql://postgres:postgres@127.0.0.1:5432/smartorder_ephemeral_test?schema=public) ' +
        'ou instale os binários locais do PostgreSQL (initdb/pg_ctl).',
    );
    process.exit(1);
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartorder-pg-test-'));
  const dataDir = path.join(tmpDir, 'data');
  const logFile = path.join(tmpDir, 'postgres.log');
  const port = await getFreePort();
  const dbName = 'smartorder_ephemeral_test';
  const user = 'smartorder_test';

  try {
    console.log(`[test:pg] Iniciando PostgreSQL temporário isolado em 127.0.0.1:${port}...`);
    execFileSync(path.join(pgBin, 'initdb'), ['-D', dataDir, '-U', user, '-A', 'trust', '--encoding=UTF8'], {
      stdio: 'pipe',
    });
    execFileSync(
      path.join(pgBin, 'pg_ctl'),
      ['-D', dataDir, '-l', logFile, '-o', `-h 127.0.0.1 -p ${port} -k ${tmpDir}`, 'start'],
      { stdio: 'pipe' },
    );
    execFileSync(path.join(pgBin, 'createdb'), ['-h', '127.0.0.1', '-p', String(port), '-U', user, dbName], {
      stdio: 'pipe',
    });

    const url = `postgresql://${user}@127.0.0.1:${port}/${dbName}?schema=public`;
    runJestPg(url);
  } finally {
    spawnSync(path.join(pgBin, 'pg_ctl'), ['-D', dataDir, '-m', 'immediate', 'stop'], {
      stdio: 'ignore',
    });
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error('[test:pg] Falha:', err?.message ?? err);
  process.exit(typeof err?.status === 'number' ? err.status : 1);
});
