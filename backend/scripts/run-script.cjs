#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const scriptName = process.argv[2];
const extraArgs = process.argv.slice(3);

if (!scriptName) {
  console.error('Uso: node scripts/run-script.cjs <script-name> [args...]');
  process.exit(1);
}

const backendRoot = path.resolve(__dirname, '..');
const compiledPath = path.join(backendRoot, 'dist', 'scripts', `${scriptName}.js`);
const tsSourcePath = path.join(backendRoot, 'scripts', `${scriptName}.ts`);

try {
  if (fs.existsSync(compiledPath)) {
    execFileSync(process.execPath, [compiledPath, ...extraArgs], {
      cwd: backendRoot,
      stdio: 'inherit',
      env: process.env,
    });
  } else if (fs.existsSync(tsSourcePath)) {
    const npxBin = process.platform === 'win32' ? 'npx.cmd' : 'npx';
    execFileSync(npxBin, ['tsx', tsSourcePath, ...extraArgs], {
      cwd: backendRoot,
      stdio: 'inherit',
      env: process.env,
    });
  } else {
    console.error(`Script "${scriptName}" não encontrado em dist/scripts/ nem em scripts/.`);
    process.exit(1);
  }
} catch (err) {
  process.exit(typeof err?.status === 'number' ? err.status : 1);
}
