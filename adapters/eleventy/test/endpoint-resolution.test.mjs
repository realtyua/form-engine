import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const RUNTIME = path.join(__dirname, '..', '..', '..', 'runtime');

async function bake({ dataFiles, site }) {
  const { default: registerForms } = await import('../lib/form-engine.js');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fe-endpoint-'));
  const dataDir = path.join(tmp, 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  for (const [name, content] of Object.entries(dataFiles)) {
    fs.writeFileSync(path.join(dataDir, name), content, 'utf8');
  }

  const globalData = {};
  const shortcodes = {};
  const beforeBuildCallbacks = [];
  const eleventyConfig = {
    globalData,
    addWatchTarget: () => {},
    addShortcode: (name, fn) => { shortcodes[name] = fn; },
    on: (event, cb) => { if (event === 'beforeBuild') beforeBuildCallbacks.push(cb); },
  };

  await registerForms(eleventyConfig, { siteDir: tmp, dataDir, engineDir: RUNTIME, site });
  for (const cb of beforeBuildCallbacks) await cb();
  return { shortcodes };
}

function formYaml(id, extra = '') {
  return `version: 1\nid: ${id}\n${extra}settings:\n  title: T\nsteps:\n  - id: main\n    rows:\n      - fields:\n          - name: name\n            type: text\n            label: Name\n`;
}

test('resolves new form name from camelCase Endpoint key', async () => {
  const { shortcodes } = await bake({
    dataFiles: { 'add-rent.yml': formYaml('add-rent') },
    site: { addRentEndpoint: '/api/add-rent' },
  });
  const html = shortcodes.formApp('add-rent');
  assert.match(html, /data-endpoint="\/api\/add-rent"/);
});

test('resolves new form name from snake_case _endpoint key', async () => {
  const { shortcodes } = await bake({
    dataFiles: { 'add-rent.yml': formYaml('add-rent') },
    site: { add_rent_endpoint: '/api/add-rent-snake' },
  });
  const html = shortcodes.formApp('add-rent');
  assert.match(html, /data-endpoint="\/api\/add-rent-snake"/);
});

test('submit.action overrides site endpoint convention', async () => {
  const { shortcodes } = await bake({
    dataFiles: { 'add-rent.yml': formYaml('add-rent', 'submit:\n  action: /api/explicit\n') },
    site: { addRentEndpoint: '/api/from-site', defaultFormEndpoint: '/api/default' },
  });
  const html = shortcodes.formApp('add-rent');
  assert.match(html, /data-endpoint="\/api\/explicit"/);
});

test('defaultFormEndpoint is fallback for unknown form name', async () => {
  const { shortcodes } = await bake({
    dataFiles: { 'custom-form.yml': formYaml('custom-form') },
    site: { defaultFormEndpoint: '/api/forms' },
  });
  const html = shortcodes.formApp('custom-form');
  assert.match(html, /data-endpoint="\/api\/forms"/);
});

test('legacy demo default remains when no site endpoint provided', async () => {
  const { shortcodes } = await bake({
    dataFiles: { 'demo.yml': formYaml('demo') },
    site: {},
  });
  const html = shortcodes.formApp('demo');
  assert.match(html, /data-endpoint="\/api\/demo"/);
});
