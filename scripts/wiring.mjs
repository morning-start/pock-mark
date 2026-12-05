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

// ---- cross-check: every error code used in src/ must exist in the catalogue ----
// Part four of the Batch 0 gate, activated in Batch 4 together with the closed
// set it needs (docs/design/03-分批计划.md). A code that is thrown but never
// registered would otherwise surface only as an unreadable message in the UI.
const CATALOGUE = join(SRC, 'lib', 'sync', 'error-codes.ts');
const usedCodes = [];
const registeredCodes = new Set();

if (existsSync(CATALOGUE)) {
  const source = readFileSync(CATALOGUE, 'utf8');
  const start = source.indexOf('export const SYNC_ERROR_CODES');
  const end = source.indexOf('} as const', start);
  const block = start >= 0 && end > start ? source.slice(start, end) : '';
  for (const match of block.matchAll(/^\s{2}([A-Z][A-Z0-9_]+):\s*\{/gm)) {
    registeredCodes.add(match[1]);
  }
  for (const file of modules) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/new SyncError\(\s*'([A-Z][A-Z0-9_]*)'/g)) {
      usedCodes.push({ file: posix(file), code: match[1] });
    }
  }
}

const unregisteredCodes = usedCodes.filter(({ code }) => !registeredCodes.has(code));

console.log(
  `wiring: ${modules.length} modules (${entrypoints.length} entrypoints), ` +
    `todo=${todo.length} maxTodo=${maxTodo} keep=${keep.length} codes=${registeredCodes.size}`,
);
for (const key of todo) console.log(`  todo  ${key}`);
for (const key of keep) console.log(`  keep  ${key}`);

let status = 0;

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
if (unregisteredCodes.length > 0) {
  console.error(`wiring: ${unregisteredCodes.length} error code(s) used but not in the catalogue:`);
  for (const { file, code } of unregisteredCodes) console.error(`  unregistered ${code} at ${file}`);
  status = 1;
}
if (existsSync(CATALOGUE) && registeredCodes.size === 0) {
  console.error('wiring: the error-code catalogue is empty — parsing it is probably broken');
  status = 1;
}

console.log(status === 0 ? 'wiring: ok' : 'wiring: FAILED');
process.exit(status);
