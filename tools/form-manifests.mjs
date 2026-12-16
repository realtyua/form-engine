#!/usr/bin/env node
/**
 * Generates worker-facing form manifests from form config YAML files.
 *
 * Usage:
 *   node tools/form-manifests.mjs --data-dir <dir> --out-dir <dir>
 *
 * Writes:
 *   <out-dir>/forms/<id>.json        for every valid form config
 *   <out-dir>/form-config.json       legacy alias for add-property (when present)
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadYaml } from './yaml.mjs';
import { buildFormManifest } from './form-manifest.mjs';

function isFormConfig(value) {
  return value && typeof value === 'object' && !Array.isArray(value) &&
    'version' in value && typeof value.id === 'string' && Array.isArray(value.steps);
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--data-dir') out.dataDir = argv[++i];
    else if (a === '--out-dir') out.outDir = argv[++i];
  }
  return out;
}

export function generateFormManifests({ dataDir, outDir }) {
  const absData = resolve(process.cwd(), dataDir);
  const absOut = resolve(process.cwd(), outDir);
  if (!existsSync(absData)) throw new Error('data dir not found: ' + absData);

  const files = readdirSync(absData).filter((f) => /\.ya?ml$/.test(f)).sort();
  const formsDir = join(absOut, 'forms');
  mkdirSync(formsDir, { recursive: true });

  const written = [];
  for (const file of files) {
    const config = loadYaml(join(absData, file));
    if (!isFormConfig(config)) continue;
    const name = file.replace(/\.ya?ml$/, '');
    if (config.id !== name) {
      throw new Error(`${file}: id "${config.id}" must match file name "${name}"`);
    }
    const manifest = buildFormManifest(config);
    const json = JSON.stringify(manifest, null, 2) + '\n';
    const outPath = join(formsDir, `${config.id}.json`);
    writeFileSync(outPath, json, 'utf8');
    written.push({ id: config.id, path: outPath, manifest });

    // Legacy alias for add-property.
    if (config.id === 'add-property') {
      writeFileSync(join(absOut, 'form-config.json'), json, 'utf8');
    }
  }
  return written;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2));
  if (!args.dataDir || !args.outDir) {
    console.error('usage: node tools/form-manifests.mjs --data-dir <dir> --out-dir <dir>');
    process.exit(2);
  }
  const written = generateFormManifests(args);
  for (const item of written) console.log(`wrote ${item.path}`);
  if (!written.length) console.log('no form configs found');
}
