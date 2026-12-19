// FE-3: the engine owns the Tailwind modal close path and status visibility.
// Bootstrap dialogs keep their jQuery lifecycle; MOD-20's hide workaround must
// still compose with the engine without receiving duplicate hidden events.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { parseHTML } from 'linkedom';

import { bindModals, hideModal, showModal } from '../runtime/modals.js';
import { bootModal } from '../runtime/modal-form.js';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function key(view, name) {
  return Object.defineProperty(
    new view.Event(name, { bubbles: true, cancelable: true }),
    'key',
    { value: 'Escape' },
  );
}

function click(node) {
  const view = node.ownerDocument.defaultView;
  node.dispatchEvent(new view.Event('click', { bubbles: true, cancelable: true }));
}

function dialogHtml(id, { bootstrap = false, hidden = true } = {}) {
  const klass = bootstrap ? 'modal fade' : (hidden ? 'fixed inset-0 hidden' : 'fixed inset-0');
  const aria = hidden ? 'true' : 'false';
  const hiddenAttr = hidden ? ' hidden' : '';
  return `<div id="${id}" class="${klass}" role="dialog" aria-hidden="${aria}"${hiddenAttr}>
    <div data-dismiss="modal" id="${id}-backdrop"></div>
    <button type="button" data-dismiss="modal" id="${id}-close">&times;</button>
  </div>`;
}

function listen(el, names, log) {
  for (const name of names) el.addEventListener(name, () => log.push(name));
}

test('open, close button and backdrop drive the Tailwind modal lifecycle', () => {
  const { window } = parseHTML(`<!doctype html><html><body>
    <button type="button" id="opener" data-toggle="modal" data-target="#demoModal">Open</button>
    ${dialogHtml('demoModal')}
  </body></html>`);
  const { document } = window;
  globalThis.window = window;
  globalThis.document = document;
  const dialog = document.getElementById('demoModal');
  const log = [];
  listen(dialog, ['show.bs.modal', 'shown.bs.modal', 'hide.bs.modal', 'hidden.bs.modal'], log);
  bindModals(document);

  click(document.getElementById('opener'));
  assert.deepEqual(log, ['show.bs.modal', 'shown.bs.modal']);
  assert.ok(!dialog.classList.contains('hidden'));
  assert.ok(!dialog.hasAttribute('hidden'));
  assert.equal(dialog.getAttribute('aria-hidden'), 'false');

  click(document.getElementById('demoModal-close'));
  assert.deepEqual(log, [
    'show.bs.modal', 'shown.bs.modal', 'hide.bs.modal', 'hidden.bs.modal',
  ]);
  assert.ok(dialog.classList.contains('hidden'));
  assert.ok(dialog.hasAttribute('hidden'));
  assert.equal(dialog.getAttribute('aria-hidden'), 'true');

  click(document.getElementById('opener'));
  click(document.getElementById('demoModal-backdrop'));
  assert.deepEqual(log.filter((name) => name === 'hide.bs.modal'), ['hide.bs.modal', 'hide.bs.modal']);
  assert.deepEqual(log.filter((name) => name === 'hidden.bs.modal'), ['hidden.bs.modal', 'hidden.bs.modal']);
});

test('Escape closes the topmost Tailwind dialog and clears the MOD-20 scroll lock', () => {
  const { window } = parseHTML(`<!doctype html><html><body>
    ${dialogHtml('tailwindModal', { hidden: false })}
    ${dialogHtml('bootstrapModal', { bootstrap: true, hidden: false })}
  </body></html>`);
  const { document } = window;
  globalThis.window = window;
  globalThis.document = document;
  const tailwind = document.getElementById('tailwindModal');
  const bootstrap = document.getElementById('bootstrapModal');
  const log = [];
  listen(tailwind, ['hide.bs.modal', 'hidden.bs.modal'], log);
  listen(bootstrap, ['hide.bs.modal', 'hidden.bs.modal'], log);
  document.body.style.overflow = 'hidden';
  tailwind.addEventListener('hidden.bs.modal', () => { document.body.style.overflow = ''; });
  bindModals(document);

  document.dispatchEvent(key(window, 'keydown'));

  assert.deepEqual(log, ['hide.bs.modal', 'hidden.bs.modal']);
  assert.ok(tailwind.classList.contains('hidden'));
  assert.equal(tailwind.getAttribute('aria-hidden'), 'true');
  assert.equal(document.body.style.overflow, '');
  assert.ok(!bootstrap.classList.contains('hidden'));
});

test('a site hide workaround finishes the lifecycle without a duplicate hidden event', () => {
  const { window } = parseHTML(`<!doctype html><html><body>${dialogHtml('siteModal', { hidden: false })}</body></html>`);
  const { document } = window;
  globalThis.window = window;
  globalThis.document = document;
  const dialog = document.getElementById('siteModal');
  let hiddenEvents = 0;
  dialog.addEventListener('hide.bs.modal', () => {
    dialog.classList.add('hidden');
    dialog.setAttribute('aria-hidden', 'true');
    dialog.dispatchEvent(new window.CustomEvent('hidden.bs.modal', { bubbles: true }));
  });
  dialog.addEventListener('hidden.bs.modal', () => { hiddenEvents += 1; });

  hideModal(dialog);

  assert.equal(hiddenEvents, 1, 'MOD-20 already dispatched hidden; the engine must not dispatch it again');
  assert.ok(dialog.classList.contains('hidden'));
  assert.equal(dialog.getAttribute('aria-hidden'), 'true');
});

function mountModal({ name = 'signup', theme = 'tailwind', behavior = {}, extra = '', statusMarkup = '' }) {
  const config = {
    version: 1,
    id: name,
    theme,
    behavior: { mode: 'modal', modal: `#${name}Modal`, ...behavior },
    submit: { action: `/api/${name}` },
    steps: [{ id: 'main', rows: [{ fields: [{ name: 'ref', type: 'text', label: 'Ref' }] }] }],
  };
  const island = JSON.stringify(config).replace(/</g, '\\u003c');
  const html = `<!doctype html><html><body>
    <button type="button" id="opener" data-toggle="modal" data-target="#${name}Modal">Open</button>
    <div id="${name}Modal" class="fixed inset-0 hidden" role="dialog" aria-hidden="true" hidden>
      <div data-dismiss="modal" id="${name}-backdrop"></div>
      <button type="button" data-dismiss="modal" id="${name}-close">&times;</button>
      <script id="${name}-config" type="application/json">${island}</script>
      <div id="${name}-app" data-endpoint="/api/${name}"></div>
      ${statusMarkup}
      ${extra}
    </div>
  </body></html>`;
  const { window } = parseHTML(html);
  globalThis.window = window;
  globalThis.document = window.document;
  return { window, document: window.document, dialog: window.document.getElementById(`${name}Modal`) };
}

test('behavior.events names survive open, dismiss and Escape', () => {
  const events = {
    show: 'modal:show', shown: 'modal:shown', hide: 'modal:hide', hidden: 'modal:hidden',
  };
  const { window, document, dialog } = mountModal({ behavior: { events } });
  const handle = bootModal(document, { name: 'signup', jQuery: null, Captcha: null, fetch: async () => ({}) });
  assert.ok(handle);
  bindModals(document);
  const log = [];
  for (const name of [...Object.values(events), 'show.bs.modal', 'hidden.bs.modal']) {
    listen(dialog, [name], log);
  }

  click(document.getElementById('opener'));
  assert.deepEqual(log, ['modal:show', 'modal:shown']);
  assert.ok(!dialog.hasAttribute('hidden'));

  click(document.getElementById('signup-close'));
  assert.deepEqual(log, ['modal:show', 'modal:shown', 'modal:hide', 'modal:hidden']);
  assert.ok(dialog.hasAttribute('hidden'));

  click(document.getElementById('opener'));
  document.dispatchEvent(key(window, 'keydown'));
  assert.deepEqual(log.slice(-2), ['modal:hide', 'modal:hidden']);
  assert.ok(dialog.hasAttribute('hidden'));
  assert.ok(!log.includes('show.bs.modal'));
  assert.ok(!log.includes('hidden.bs.modal'));
});

const okFetch = () => Promise.resolve({ ok: true, json: async () => ({ success: true }) });
const failFetch = () => Promise.resolve({ ok: false, json: async () => ({ ok: false, error: 'E_TEST' }) });

for (const theme of ['bootstrap4', 'tailwind']) {
  test(`${theme} status blocks use theme-neutral visibility after success and error`, async () => {
    const hiddenClass = theme === 'bootstrap4' ? ' class="d-none"' : ' hidden';
    const statusMarkup = `
      <div id="signup-error"${hiddenClass}>Помилка</div>
      <div id="signup-success"${hiddenClass}>Готово</div>
      <div data-form-notice${hiddenClass}>Локально</div>
      <div id="signup-done"${hiddenClass}>Дякуємо</div>
      <div data-field-group>Field</div>`;
    const { window, document } = mountModal({
      theme,
      behavior: {
        status: { error: '#signup-error', success: '#signup-success' },
        success: { hide: '#signup-app', show: '#signup-done' },
      },
      statusMarkup,
    });
    let response = okFetch();
    const handle = bootModal(document, {
      name: 'signup',
      jQuery: null,
      Captcha: null,
      fetch: () => response,
      setTimeout: () => 0,
    });
    assert.ok(handle);
    const node = (id) => document.getElementById(id);
    const isHidden = (el) => el.hasAttribute('hidden') || el.classList.contains('d-none');

    assert.ok(isHidden(node('signup-error')));
    assert.ok(isHidden(node('signup-success')));

    handle.form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await flush(); await flush();

    assert.ok(!isHidden(node('signup-success')));
    assert.ok(isHidden(node('signup-error')));
    assert.ok(isHidden(node('signup-done')) === false);
    assert.ok(isHidden(node('signup-app')));
    assert.ok(isHidden(handle.form.querySelector('[data-field-group]')));

    response = failFetch();
    handle.form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await flush(); await flush();

    assert.ok(!isHidden(node('signup-error')));
    assert.ok(isHidden(node('signup-success')));
    assert.ok(!isHidden(document.querySelector('[data-form-submit], [data-form-action="submit"]')));
  });
}

test('showModal and hideModal ignore Bootstrap dialogs', () => {
  const { window } = parseHTML(`<!doctype html><html><body>${dialogHtml('bsModal', { bootstrap: true, hidden: false })}</body></html>`);
  const { document } = window;
  globalThis.window = window;
  globalThis.document = document;
  const dialog = document.getElementById('bsModal');
  const log = [];
  listen(dialog, ['show.bs.modal', 'shown.bs.modal', 'hide.bs.modal', 'hidden.bs.modal'], log);

  showModal(dialog);
  hideModal(dialog);

  assert.deepEqual(log, []);
  assert.equal(dialog.getAttribute('aria-hidden'), 'false');
  assert.ok(!dialog.hasAttribute('hidden'));
});
