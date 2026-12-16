import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { buildFormManifest } from '../tools/form-manifest.mjs';
import { generateFormManifests } from '../tools/form-manifests.mjs';

test('buildFormManifest builds generic manifest with sendEmail default true', () => {
  const config = {
    version: 1,
    id: 'add-rent',
    settings: { title: 'Rent' },
    submit: { action: '/api/add-rent' },
    steps: [
      { id: 'main', rows: [{ fields: [
        { name: 'email', type: 'email', label: 'Email' },
        { name: 'map', type: 'widgets', widget: 'location', name2: 'x' },
      ] }] },
    ],
  };
  // note: location widget shape in real config uses name/type/widget; our flatten skips widgets
  const manifest = buildFormManifest({
    ...config,
    steps: [
      { id: 'main', rows: [{ fields: [
        { name: 'email', type: 'email', label: 'Email' },
        { name: 'location_widget', type: 'widgets', widget: 'location', fields: [
          { name: 'region', children: 'locality' },
          { name: 'locality', parent: 'region' },
        ] },
        { name: 'captcha_widget', type: 'widgets', widget: 'captcha', action: 'add_rent' },
      ] }] },
    ],
    captcha: { enabled: true, sitekey: 'k' },
  });

  assert.equal(manifest.id, 'add-rent');
  assert.deepEqual(manifest.fields.map(f => f.name), ['email']);
  assert.deepEqual(manifest.location.fields, ['region', 'locality']);
  assert.equal(manifest.locationWidget.widget, 'location');
  assert.equal(manifest.captcha.action, 'add_rent');
  assert.equal(manifest.submit.sendEmail, true);
});

test('buildFormManifest respects submit.sendEmail false', () => {
  const manifest = buildFormManifest({
    version: 1,
    id: 'demo',
    settings: {},
    submit: { sendEmail: false },
    steps: [{ id: 's', rows: [{ fields: [{ name: 'name', type: 'text' }] }] }],
  });
  assert.equal(manifest.submit.sendEmail, false);
  assert.deepEqual(manifest.fields.map(f => f.name), ['name']);
});

test('generateFormManifests writes forms/<id>.json and add-property alias', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fe-manifest-'));
  const dataDir = path.join(tmp, 'data');
  const outDir = path.join(tmp, 'out');
  fs.mkdirSync(dataDir, { recursive: true });
  const yml = (id) => `version: 1\nid: ${id}\nsettings:\n  title: T\nsteps:\n  - id: main\n    rows:\n      - fields:\n          - name: email\n            type: email\n            label: Email\n`;
  fs.writeFileSync(path.join(dataDir, 'add-property.yml'), yml('add-property'), 'utf8');
  fs.writeFileSync(path.join(dataDir, 'add-rent.yml'), yml('add-rent'), 'utf8');

  const written = generateFormManifests({ dataDir, outDir });
  assert.equal(written.length, 2);
  assert.ok(fs.existsSync(path.join(outDir, 'forms', 'add-property.json')));
  assert.ok(fs.existsSync(path.join(outDir, 'forms', 'add-rent.json')));
  assert.ok(fs.existsSync(path.join(outDir, 'form-config.json')));

  const alias = JSON.parse(fs.readFileSync(path.join(outDir, 'form-config.json'), 'utf8'));
  const ap = JSON.parse(fs.readFileSync(path.join(outDir, 'forms', 'add-property.json'), 'utf8'));
  assert.deepEqual(alias, ap);
  assert.equal(ap.submit.sendEmail, true);
});

test('validate-config --strict accepts submit.sendEmail', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fe-validate-'));
  const cfg = path.join(tmp, 'demo.yml');
  fs.writeFileSync(cfg, [
    'version: 1',
    'id: demo',
    'settings:',
    '  title: Demo',
    'submit:',
    '  sendEmail: false',
    'steps:',
    '  - id: main',
    '    rows:',
    '      - fields:',
    '          - name: name',
    '            type: text',
    '            label: Name',
    '',
  ].join('\n'), 'utf8');

  const out = execFileSync(process.execPath, ['tools/validate-config.mjs', cfg, '--strict'], {
    cwd: path.resolve('.'),
    encoding: 'utf8',
  });
  assert.match(out, /valid/);
});