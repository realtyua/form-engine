#!/usr/bin/env node
// Directory-wide gate: validate every *.yml form config in a directory.
//
//   node tools/validate-configs.mjs src/_data --strict
//
// No config names are hard-coded: a newly added YAML file joins the gate on the
// next run. The first bad file stops the run with exit 1 and its name on stderr.
// Shared parsing/schema/strict logic lives in validate-config-core.mjs, so the
// single-file validate-config.mjs and this tool cannot drift apart.

import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { loadConfig, loadSchema, matches, collectUnknown } from './validate-config-core.mjs';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const target = args.find((a) => !a.startsWith('--'));
if (!target) {
  console.error('usage: node tools/validate-configs.mjs <dir> [--strict]');
  process.exit(2);
}

function fail(file, lines) {
  console.error(`${file}: ${lines[0]}`);
  for (const line of lines.slice(1)) console.error(line);
  process.exit(1);
}

const dir = resolve(process.cwd(), target);
if (!existsSync(dir) || !statSync(dir).isDirectory()) {
  console.error(`not a directory: ${dir}`);
  process.exit(2);
}

const files = readdirSync(dir).filter((name) => name.endsWith('.yml')).sort();
if (files.length === 0) {
  console.error(`no YAML configs in ${dir}`);
  process.exit(2);
}

const schema = loadSchema();
for (const name of files) {
  const file = join(target, name);
  let config;
  try {
    config = loadConfig(join(dir, name));
  } catch (error) {
    fail(file, [`could not read config: ${error.message}`]);
  }

  const errors = matches(config, schema, schema);
  if (errors.length > 0) {
    fail(file, [`${errors.length} schema error(s)`, ...errors.map((err) => `  ${err}`)]);
  }

  const unknown = [];
  if (strict) collectUnknown(config, schema, schema, '', unknown);
  if (unknown.length > 0) {
    if (strict) {
      fail(file, [`valid, ${unknown.length} key(s) outside the schema`, ...unknown.map((key) => `  ? ${key}`)]);
    }
    console.log(`${file}: valid, ${unknown.length} key(s) outside the schema`);
    for (const key of unknown) console.log(`  ? ${key}`);
  }

  console.log(`${file}: valid (schema version ${config.version}, id "${config.id}")`);
  if (!strict && unknown.length > 0) {
    console.log(`NOTE: ${unknown.length} unknown key(s) - accepted, but no renderer honours them yet.`);
  }
}
