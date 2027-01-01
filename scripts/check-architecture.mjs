// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Checks the layers: view <-> BLoC <-> repository <-> service.
// The breaks that are left from before are listed in architecture-exceptions.json: a new break fails, and so does
// an entry that no longer breaks its rule. `--write` rewrites the list from what the code does now, so it can also
// add entries; check its diff only removes them.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const app = join(root, 'src', 'app');
const listFile = join(root, 'scripts', 'architecture-exceptions.json');

/** Where the generated clients live, and where they may be used besides there. */
const GENERATED =
  /^(api\/generated|auth-api\/generated|crud-api\/generated|incidents-api\/generated|messages-api\/generated)\//;
const SERVICES = /^(data|api|auth-api|crud-api|incidents-api|messages-api)\//;
/** Wires the generated client's base URL at start-up. */
const WIRING = new Set(['app.config.ts']);

const REPOSITORY = /^data\/(.+\.repository|request-cache)$/;
const BLOC = /(\.bloc|^core\/bloc\/bloc)$/;

/** An import brings only types: DTOs, request parameter types, or `import type`. */
const typesOnly = ({ typeKeyword, names, path }) =>
  typeKeyword ||
  /\/models(\/|$)/.test(path) ||
  (names.length > 0 && names.every((n) => n.startsWith('type ') || n.endsWith('$Params')));

/** An import that can call a backend: a generated client, or the wrapper of fbmcp-a's. */
const callsBackend = (i) =>
  i.path === 'auth-api/auth-api' ||
  i.path === 'crud-api/crud-api' ||
  i.path === 'incidents-api/incidents-api' ||
  i.path === 'messages-api/messages-api'
    ? !typesOnly(i)
    : GENERATED.test(i.path + '/') && !typesOnly(i);

const RULES = {
  'generated-client': {
    says: 'only data/ may call a generated API client',
    breaks: (file, imports) =>
      !SERVICES.test(file) && !WIRING.has(file) && imports.some(callsBackend),
  },
  'generated-types': {
    says: 'outside data/, use domain types instead of the generated DTOs',
    breaks: (file, imports) =>
      !SERVICES.test(file) && imports.some((i) => GENERATED.test(i.path + '/') && typesOnly(i)),
  },
  'presentational-ui': {
    says: 'ui/ and charts/ take inputs: no repository and no BLoC',
    breaks: (file, imports) =>
      /^(ui|charts)\//.test(file) &&
      imports.some((i) => REPOSITORY.test(i.path) || BLOC.test(i.path)),
  },
  'view-through-bloc': {
    says: 'a component reads data through its BLoC, not a repository',
    breaks: (file, imports, source) =>
      !file.startsWith('data/') &&
      source.includes('@Component(') &&
      imports.some((i) => REPOSITORY.test(i.path)),
  },
  'one-access-object': {
    says: "only core/access.ts knows the user's roles and permissions: ask Access.may() or Access.opens()",
    breaks: (file, imports) =>
      !/^(core\/access\.ts|data\/)/.test(file) &&
      imports.some((i) => i.path === 'data/session.repository'),
  },
};

/** The relative imports of a source file, with paths from src/app. */
function importsOf(file, source) {
  const statement =
    /(?:import|export)\s+(type\s+)?(?:\{([^}]*)\}|[\w*\s,]+?)\s+from\s*'(\.[^']*)'|import\(\s*'(\.[^']*)'/g;
  return [...source.matchAll(statement)].map((m) => ({
    typeKeyword: !!m[1],
    names: (m[2] ?? '')
      .split(',')
      .map((n) => n.trim())
      .filter(Boolean),
    path: posix.join(posix.dirname(file), m[3] ?? m[4]),
  }));
}

const found = Object.fromEntries(Object.keys(RULES).map((rule) => [rule, []]));
for (const entry of readdirSync(app, { recursive: true })) {
  const file = entry.split(sep).join('/');
  if (!file.endsWith('.ts') || file.endsWith('.spec.ts') || GENERATED.test(file)) continue;
  const source = readFileSync(join(app, entry), 'utf8');
  const imports = importsOf(file, source);
  for (const [rule, { breaks }] of Object.entries(RULES)) {
    if (breaks(file, imports, source)) found[rule].push(file);
  }
}
for (const files of Object.values(found)) files.sort();

if (process.argv.includes('--write')) {
  writeFileSync(listFile, JSON.stringify(found, null, 2) + '\n');
  console.log('Wrote ' + relative(root, listFile));
} else {
  const listed = JSON.parse(readFileSync(listFile, 'utf8'));
  const problems = [];
  for (const [rule, { says }] of Object.entries(RULES)) {
    const known = new Set(listed[rule]);
    for (const file of found[rule]) {
      if (!known.has(file)) problems.push(`src/app/${file}: ${says}.`);
    }
    for (const file of known) {
      if (!found[rule].includes(file)) {
        problems.push(`src/app/${file}: follows "${rule}" now; remove it from the exceptions.`);
      }
    }
  }
  const left = Object.values(found).reduce((n, files) => n + files.length, 0);
  if (problems.length) {
    console.error('Architecture check failed:\n  ' + problems.join('\n  '));
    process.exit(1);
  }
  console.log(`Architecture check passed (${left} known exceptions left).`);
}
