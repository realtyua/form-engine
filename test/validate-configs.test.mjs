// FE-2: the directory gate must find new YAML configs without a name list and
// must fail on the first bad one with its file name. The single-file CLI keeps
// its own CLI contract, so both tools share the core but not the exit policy.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TOOL = join(ROOT, 'tools', 'validate-configs.mjs');
const SINGLE = join(ROOT, 'tools', 'validate-config.mjs');

function config(id) {
  return [
    'version: 1',
    `id: ${id}`,
    'settings:',
    '  title: Test',
    'steps:',
    '  - id: main',
    '    rows:',
    '      - fields:',
    '          - name: name',
    '            type: text',
    '            label: Name',
    '',
  ].join('\n');
}

function run(tool, ...args) {
  return spawnSync(process.execPath, [tool, ...args], { cwd: ROOT, encoding: 'utf8' });
}

function withDir(fn) {
  const dir = mkdtempSync(join(tmpdir(), 'fe-validate-configs-'));
  try {
    fn(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

test('validate-configs --strict validates every YAML file in the directory', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'alpha.yml'), config('alpha'), 'utf8');
    writeFileSync(join(dir, 'beta.yml'), config('beta'), 'utf8');
    writeFileSync(join(dir, 'notes.txt'), 'not a form config', 'utf8');

    const result = run(TOOL, dir, '--strict');
    assert.equal(result.status, 0, `${result.stderr}${result.stdout}`);
    assert.match(result.stdout, /alpha\.yml: valid \(schema version 1, id "alpha"\)/);
    assert.match(result.stdout, /beta\.yml: valid \(schema version 1, id "beta"\)/);
    assert.doesNotMatch(result.stdout, /notes\.txt/);
  });
});

test('a YAML file added after the first run joins the gate without code changes', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'known.yml'), config('known'), 'utf8');
    const first = run(TOOL, dir, '--strict');
    assert.equal(first.status, 0, first.stderr);
    assert.doesNotMatch(first.stdout, /brand-new\.yml/);

    writeFileSync(join(dir, 'brand-new.yml'), config('brand-new'), 'utf8');
    const second = run(TOOL, dir, '--strict');
    assert.equal(second.status, 0, `${second.stderr}${second.stdout}`);
    assert.match(second.stdout, /brand-new\.yml: valid \(schema version 1, id "brand-new"\)/);
  });
});

test('an unknown key fails with exit 1 and the file name', () => {
  withDir((dir) => {
    writeFileSync(join(dir, 'good.yml'), config('good'), 'utf8');
    writeFileSync(
      join(dir, 'bad.yml'),
      `${config('bad')}submit:\n  localHosts: ["localhost"]\n`,
      'utf8'
    );

    const result = run(TOOL, dir, '--strict');
    assert.equal(result.status, 1, result.stdout);
    assert.match(result.stderr, /bad\.yml/);
    assert.match(result.stderr, /unknown key "localHosts"/);
  });
});

test('the single-file CLI keeps its contract', () => {
  withDir((dir) => {
    const good = join(dir, 'good.yml');
    writeFileSync(good, config('good'), 'utf8');
    const valid = run(SINGLE, good, '--strict');
    assert.equal(valid.status, 0, valid.stderr);
    assert.match(valid.stdout, /valid \(schema version 1, id "good"\)/);

    const bad = join(dir, 'bad.yml');
    writeFileSync(bad, `${config('bad')}submit:\n  localHosts: ["localhost"]\n`, 'utf8');
    const invalid = run(SINGLE, bad, '--strict');
    assert.equal(invalid.status, 1, invalid.stdout);
    assert.match(invalid.stderr, /schema error/);
  });
});

test('missing arguments and a missing directory exit 2', () => {
  assert.equal(run(TOOL).status, 2);
  withDir((dir) => {
    const result = run(TOOL, join(dir, 'absent'), '--strict');
    assert.equal(result.status, 2);
    assert.match(result.stderr, /not a directory/);
  });
});
