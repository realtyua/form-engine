#!/usr/bin/env node
// Generates worker-facing form manifests for form configs in a data directory.
// Symmetric to the Eleventy manifest output; uses the shared engine builder.
//
// Usage:
//   node _form-engine/adapters/jekyll/tools/gen-form-manifests.mjs --data-dir _data --out-dir assets/data

import { generateFormManifests } from '../../../tools/form-manifests.mjs';

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--data-dir') out.dataDir = argv[++i];
    else if (a === '--out-dir') out.outDir = argv[++i];
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const written = generateFormManifests({
  dataDir: args.dataDir || '_data',
  outDir: args.outDir || 'assets/data',
});
for (const item of written) console.log(`wrote ${item.path}`);
if (!written.length) console.log('no form configs found');
