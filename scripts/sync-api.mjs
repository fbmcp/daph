// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Keeps the API files in api/ and the clients generated from them up to date.
//
// Default: copies each API file that changed in its service's checkout next to this one, and generates the clients
// that no longer match. A service that is not checked out is skipped: its file in api/ is used as it is.
// `--check` changes nothing and fails when something is out of date. It is the default when CI is set.

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const check = process.argv.includes('--check') || Boolean(process.env.CI);

const CLIENTS = [
  { config: 'ng-openapi-gen.json', source: 'fbmcp-c/docs/api/operator.openapi.json' },
  { config: 'ng-openapi-gen.auth.json', source: 'fbmcp-a/docs/api/auth.openapi.json' },
  {
    config: 'ng-openapi-gen.crud.json',
    source: 'fbmcp-crud/real-estate/docs/api/real-estate.openapi.json',
  },
  {
    config: 'ng-openapi-gen.incidents.json',
    source: 'fbmcp-crud/monitoring/docs/api/monitoring.openapi.json',
  },
  {
    config: 'ng-openapi-gen.messages.json',
    source: 'fbmcp-crud/real-estate/messages/docs/api/messages.openapi.json',
  },
];

function generate(config, output) {
  const cli = join(root, 'node_modules', 'ng-openapi-gen', 'lib', 'index.js');
  const args = [cli, '--config', config, ...(output ? ['--output', output] : [])];
  const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });
  if (run.status !== 0) {
    throw new Error(`ng-openapi-gen failed for ${config}:\n${run.stdout}${run.stderr}`);
  }
}

/** Every file below a folder, as path -> content. */
function filesOf(folder) {
  if (!existsSync(folder)) return new Map();
  return new Map(
    readdirSync(folder, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => [path.slice(folder.length + 1), readFileSync(path, 'utf8')]),
  );
}

/** Whether the saved client is exactly what the generator makes from the saved API file. */
function clientMatches(config, output) {
  const temp = mkdtempSync(join(tmpdir(), 'daph-api-'));
  try {
    generate(config, temp);
    const fresh = filesOf(temp);
    const saved = filesOf(join(root, output));
    return (
      fresh.size === saved.size && [...fresh].every(([path, text]) => saved.get(path) === text)
    );
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const stale = [];
for (const { config, source } of CLIENTS) {
  const { input, output } = JSON.parse(readFileSync(join(root, config), 'utf8'));
  const from = join(root, '..', source);
  const saved = join(root, input);
  if (existsSync(from)) {
    const text = readFileSync(from, 'utf8');
    if (text !== readFileSync(saved, 'utf8')) {
      stale.push(`${input} differs from ${source}`);
      if (!check) writeFileSync(saved, text);
    }
  }
  if (!clientMatches(config, output)) {
    stale.push(`${output} does not match ${input}`);
    if (!check) generate(config);
  }
}

if (stale.length === 0) {
  console.log('API clients are up to date.');
} else if (check) {
  console.error(`API clients are out of date:\n  ${stale.join('\n  ')}\nRun: npm run api`);
  process.exit(1);
} else {
  console.log(`API clients updated:\n  ${stale.join('\n  ')}`);
}
