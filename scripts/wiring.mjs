#!/usr/bin/env node
/**
 * Wiring gate — Batch 0 of docs/design/03-分批计划.md.
 *
 * Finds modules under `src/` that no production file imports: the signature of
 * "written, never wired". Tests do not count as callers, because a module that
 * only its own tests import cannot reach a user.
 *
 * Four parts, per the design:
 *   scanner  — this file
 *   allowlist— scripts/wiring.allowlist.json (`keep` is legitimate, `todo` is debt)
 *   ratchet  — `maxTodo` may only fall; the number is a budget, not a report
 *   cross-check — deferred to Batch 4 on purpose: the project has no closed set
 *                 (event types / error codes) yet. It activates together with
 *                 src/lib/sync/error-codes.ts.
 *
 * Usage: node scripts/wiring.mjs
 * Exit:  0 clean · 1 new or stale debt · 2 bad configuration
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const ALLOWLIST = join(ROOT, 'scripts', 'wiring.allowlist.json');
const CODE_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.svelte']);

/** Paths are reported relative to the repository root, POSIX style, for stable diffs. */
const posix = (abs) => relative(ROOT, abs).split(sep).join('/');

function walk(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) out.push(...walk(full));
    else out.push(full);
  }
  return out;
}

/** Every module specifier a file mentions — static imports, re-exports and dynamic imports. */
const SPECIFIER = /\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|(?:^|\n)\s*import\s+['"]([^'"]+)['"]/g;

function specifiersOf(file) {
  const source = readFileSync(file, 'utf8');
  const found = [];
  for (const match of source.matchAll(SPECIFIER)) {
    const spec = match[1] ?? match[2] ?? match[3];
    if (spec) found.push(spec);
  }
  return found;
}

/** Resolve a specifier to a file inside src/, or null when it points outside the project. */
function resolveSpecifier(fromFile, spec) {
  let base;
  if (spec.startsWith('.')) base = resolve(dirname(fromFile), spec);
  else if (spec.startsWith('~/') || spec.startsWith('@/')) base = resolve(SRC, spec.slice(2));
  else return null;

  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.svelte`,
    `${base}.js`,
    join(base, 'index.ts'),
    join(base, 'index.svelte'),
  ];
  for (const candidate of candidates) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return base;
}

function fail(message) {
  console.error(`wiring: ${message}`);
  process.exit(2);
}

if (!existsSync(ALLOWLIST)) fail(`missing allowlist at ${posix(ALLOWLIST)}`);

let allowlist;
try {
  allowlist = JSON.parse(readFileSync(ALLOWLIST, 'utf8'));
} catch (cause) {
  fail(`allowlist is not valid JSON: ${cause instanceof Error ? cause.message : cause}`);
}

const maxTodo = allowlist.maxTodo;
if (!Number.isInteger(maxTodo) || maxTodo < 0) fail('allowlist.maxTodo must be a non-negative integer');
const allowTodo = new Set((allowlist.todo ?? []).map(String));
const allowKeep = new Set((allowlist.keep ?? []).map(String));

const modules = walk(SRC).filter(
  (file) => CODE_EXT.has(extname(file)) && !file.endsWith('.d.ts'),
);
const entrypoints = modules.filter((file) => posix(file).startsWith('src/entrypoints/'));
const libraryModules = modules.filter((file) => !entrypoints.includes(file));

const imported = new Set();
for (const file of modules) {
  for (const spec of specifiersOf(file)) {
    const target = resolveSpecifier(file, spec);
    if (target) imported.add(target);
  }
}

const orphanFiles = libraryModules.filter((file) => !imported.has(file));
const todo = [];
const keep = [];
for (const file of orphanFiles) {
  const key = posix(file);
  if (allowTodo.has(key)) todo.push(key);
  else if (allowKeep.has(key)) keep.push(key);
  else todo.push(key); // unlisted debt is reported as debt until someone classifies it
}

const stale = [...allowTodo].filter((key) => !orphanFiles.some((file) => posix(file) === key));
const unlisted = todo.filter((key) => !allowTodo.has(key));

let status = 0;

// ---- cross-check: every error code used in src/ must exist in its catalogue ----
// The fourth part of the gate: a code that is thrown but never registered would
// otherwise reach the user as an unreadable fragment.
const CATALOGUES = [
  { className: 'SyncError', file: join(SRC, 'lib', 'sync', 'error-codes.ts'), table: 'SYNC_ERROR_CODES', label: 'codes' },
  { className: 'AgentError', file: join(SRC, 'lib', 'agent', 'errors.ts'), table: 'AGENT_ERROR_CODES', label: 'agentCodes' },
];

const unregisteredCodes = [];
const catalogueSummary = [];

for (const catalogue of CATALOGUES) {
  if (!existsSync(catalogue.file)) continue;
  const source = readFileSync(catalogue.file, 'utf8');
  const startIndex = source.indexOf(`export const ${catalogue.table}`);
  const endIndex = source.indexOf('} as const', startIndex);
  const body = startIndex >= 0 && endIndex > startIndex ? source.slice(startIndex, endIndex) : '';
  const registered = new Set([...body.matchAll(/^\s{2}([A-Z][A-Z0-9_]+):\s*\{/gm)].map((match) => match[1]));
  catalogueSummary.push(`${catalogue.label}=${registered.size}`);

  if (registered.size === 0) {
    console.error(`wiring: catalogue ${catalogue.table} parsed as empty — the scanner is probably broken`);
    status = 1;
    continue;
  }

  const pattern = new RegExp(`new ${catalogue.className}\\(\\s*'([A-Z][A-Z0-9_]*)'`, 'g');
  for (const file of modules) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(pattern)) {
      if (!registered.has(match[1])) {
        unregisteredCodes.push({ file: posix(file), code: match[1], className: catalogue.className });
      }
    }
  }
}

// ---- declared permissions must be used ----
// The manifest is a promise. A permission nothing in src/ touches is the same
// false completion as an unwired module: the API surface exists on paper only.
// Permissions with no direct API (unlimitedStorage, activeTab) are allowlisted.
// A permission counts as used when src/ touches its namespace (`.menus`,
// `.bookmarks`) or, for favicon, the documented endpoint. Anything accessed
// through a typed facade still contains the `.name` token, so the check stays
// structural rather than tied to one call shape.
const PERMISSION_API = {
  bookmarks: /\.bookmarks\b/,
  storage: /\.storage\b/,
  alarms: /\.alarms\b/,
  menus: /\.menus\b/,
  contextMenus: /\.contextMenus\b/,
  action: /\.action\b/,
  tabs: /\.tabs\b/,
  scripting: /\.scripting\b/,
  notifications: /\.notifications\b/,
  cookies: /\.cookies\b/,
  favicon: /_favicon/,
};
const NOT_PERMISSIONS = new Set(['firefox', 'chrome', 'edge', 'safari', 'chromium']);

function declaredPermissions() {
  const config = join(ROOT, 'wxt.config.ts');
  if (!existsSync(config)) return [];
  const source = readFileSync(config, 'utf8');
  const start = source.indexOf('permissions:');
  if (start < 0) return [];
  const end = source.indexOf(']', start);
  const slice = end > start ? source.slice(start, end) : source.slice(start);
  const found = [...slice.matchAll(/'([A-Za-z][A-Za-z0-9]*)'/g)]
    .map((match) => match[1])
    .filter((name) => !NOT_PERMISSIONS.has(name));
  return [...new Set(found)];
}

const permissionsWithoutApi = new Set((allowlist.permissionsWithoutApi ?? []).map(String));
const declared = declaredPermissions();
const unusedPermissions = [];
const unknownPermissions = [];
const allSource = modules.map((file) => readFileSync(file, 'utf8')).join('\n');
for (const permission of declared) {
  if (permissionsWithoutApi.has(permission)) continue;
  const pattern = PERMISSION_API[permission];
  if (!pattern) {
    unknownPermissions.push(permission);
    continue;
  }
  if (!pattern.test(allSource)) unusedPermissions.push(permission);
}

console.log(
  `wiring: ${modules.length} modules (${entrypoints.length} entrypoints), ` +
    `todo=${todo.length} maxTodo=${maxTodo} keep=${keep.length} ` +
    `permissions=${declared.length} unusedPermissions=${unusedPermissions.length} ${catalogueSummary.join(' ')}`,
);
for (const key of todo) console.log(`  todo  ${key}`);
for (const key of keep) console.log(`  keep  ${key}`);

if (unlisted.length > 0) {
  console.error(`wiring: ${unlisted.length} unlisted orphan module(s) — wire them or add to allowlist.todo`);
  status = 1;
}
if (stale.length > 0) {
  console.error(`wiring: ${stale.length} stale allowlist entr(ies) — these are wired now, remove them:`);
  for (const key of stale) console.error(`  stale ${key}`);
  status = 1;
}
if (todo.length > maxTodo) {
  console.error(`wiring: todo=${todo.length} exceeds maxTodo=${maxTodo} — the ratchet only goes down`);
  status = 1;
}
if (unusedPermissions.length > 0) {
  console.error(`wiring: ${unusedPermissions.length} declared permission(s) never used in src/ — implement them or drop them from the manifest:`);
  for (const permission of unusedPermissions) console.error(`  unused ${permission}`);
  status = 1;
}
if (unknownPermissions.length > 0) {
  console.error(`wiring: unknown permission(s) — add them to PERMISSION_API or allowlist.permissionsWithoutApi:`);
  for (const permission of unknownPermissions) console.error(`  unknown ${permission}`);
  status = 1;
}
if (unregisteredCodes.length > 0) {
  console.error(`wiring: ${unregisteredCodes.length} error code(s) used but not in the catalogue:`);
  for (const { file, code, className } of unregisteredCodes) {
    console.error(`  unregistered ${code} at ${file} (${className})`);
  }
  status = 1;
}

console.log(status === 0 ? 'wiring: ok' : 'wiring: FAILED');
process.exit(status);