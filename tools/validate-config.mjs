#!/usr/bin/env node
// Validates a form config against schema/form-config.schema.json.
//
//   node tools/validate-config.mjs _data/add-property.yml
//   node tools/validate-config.mjs _data/add-property.yml --strict
//   node tools/validate-config.mjs assets/data/form-config.json
//
// No npm dependencies on purpose: the same check has to run in CI, in an editor
// task and inside the browser runtime without a package install. YAML is read
// through Ruby (psych), which Jekyll already requires.
//
// --strict additionally reports field keys that are not in the schema. The
// schema keeps `field` open on purpose, so that is where typos hide.

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadConfig, loadSchema, matches, collectUnknown } from './validate-config-core.mjs';

const args = process.argv.slice(2);
const strict = args.includes('--strict');
const target = args.find((a) => !a.startsWith('--'));
if (!target) {
  console.error('usage: node tools/validate-config.mjs <config.yml|config.json> [--strict]');
  process.exit(2);
}

// ---------------------------------------------------------------- running

const file = resolve(process.cwd(), target);
if (!existsSync(file)) {
  console.error(`not found: ${file}`);
  process.exit(2);
}

const schema = loadSchema();
const config = loadConfig(file);

const errors = matches(config, schema, schema);
if (errors.length > 0) {
  console.error(`${target}: ${errors.length} schema error(s)`);
  for (const err of errors) console.error(`  ${err}`);
  process.exit(1);
}

let warnings = 0;
if (strict) {
  const unknown = [];
  collectUnknown(config, schema, schema, '', unknown);
  if (unknown.length > 0) {
    warnings = unknown.length;
    console.log(`${target}: valid, ${unknown.length} key(s) outside the schema`);
    for (const key of unknown) console.log(`  ? ${key}`);
  }
}

console.log(`${target}: valid (schema version ${config.version}, id "${config.id}")`);
if (warnings > 0) {
  console.log(`NOTE: ${warnings} unknown key(s) - accepted, but no renderer honours them yet.`);
}
