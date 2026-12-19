// Addon (prepend/append button) modals.
//
// A modal is declared on the button that opens it and is rendered next to the
// form, outside it - the button only carries `data-target="#<id>"`. So the id
// rule lives here once: the theme that paints the button, the theme that paints
// the dialog and the page shell that collects the dialogs must all agree, or a
// click opens nothing.

/** `modal_<field>_<side>` unless the config names the modal itself. */
export function modalIdFor(field, side) {
  const modal = field[side] && field[side].button && field[side].button.modal;
  return (modal && modal.id) || `modal_${field.name}_${side}`;
}

/** Walks the rows the renderer walks, so no field the form shows is missed. */
function walkRows(rows, visit) {
  for (const row of rows || []) {
    for (const field of row.fields || []) visit(field);
    for (const col of row.cols || []) walkRows(col.rows, visit);
  }
}

/**
 * Every modal the config defines, in render order, deduplicated by id.
 *
 * Two fields may point at the same dialog (config `modal.id` shared); the
 * second declaration is dropped so the page carries one element per id.
 *
 * @param {object} config parsed form config
 * @returns {Array<{id: string, modal: object}>}
 */
export function collectModals(config) {
  const seen = new Set();
  const out = [];
  for (const step of (config && config.steps) || []) {
    walkRows(step.rows, (field) => {
      for (const side of ['prepend', 'append']) {
        const value = field[side];
        const modal = value && value.button && value.button.modal;
        if (!modal) continue;
        const id = modalIdFor(field, side);
        if (seen.has(id)) continue;
        seen.add(id);
        out.push({ id, modal });
      }
    });
  }
  return out;
}

const isBootstrapModal = (el) => Boolean(el && el.classList && el.classList.contains('modal'));
const fire = (el, type) => {
  const view = el.ownerDocument && el.ownerDocument.defaultView;
  const CustomEventCtor = (view && view.CustomEvent) ||
    (typeof CustomEvent !== 'undefined' ? CustomEvent : Event);
  el.dispatchEvent(new CustomEventCtor(type, { bubbles: true }));
};

/** Event names come from the mounted config, so behavior.events stays authoritative. */
function eventsFor(el, defaults) {
  try {
    const declared = JSON.parse(el.getAttribute('data-form-modal-events') || '{}');
    return {
      show: declared.show || defaults.show,
      shown: declared.shown || defaults.shown,
      hide: declared.hide || defaults.hide,
      hidden: declared.hidden || defaults.hidden,
    };
  } catch {
    return defaults;
  }
}

/** A site workaround may finish the hide on the `hide` event itself. */
const isHidden = (el) => Boolean(
  el && (
    el.hidden === true ||
    (el.classList && el.classList.contains('hidden')) ||
    (el.getAttribute && el.getAttribute('aria-hidden') === 'true')
  ),
);

/**
 * Show a non-Bootstrap dialog with the same lifecycle Bootstrap would emit.
 * Bootstrap dialogs are left to Bootstrap itself.
 */
export function showModal(el) {
  if (!el || isBootstrapModal(el)) return;
  const events = eventsFor(el, {
    show: 'show.bs.modal',
    shown: 'shown.bs.modal',
  });
  el.classList.remove('hidden');
  el.hidden = false;
  el.setAttribute('aria-hidden', 'false');
  fire(el, events.show);
  fire(el, events.shown);
}

/**
 * Hide a non-Bootstrap dialog with the full lifecycle (hide -> hidden).
 * Bootstrap dialogs are left to Bootstrap itself so jQuery/Bootstrap owns them.
 */
export function hideModal(el) {
  if (!el || isBootstrapModal(el)) return;
  const events = eventsFor(el, {
    hide: 'hide.bs.modal',
    hidden: 'hidden.bs.modal',
  });
  fire(el, events.hide);
  // MOD-20 sites handle `hide.bs.modal` themselves (add hidden, aria-hidden and
  // dispatch hidden). Do not double-dispatch hidden when that happened.
  if (isHidden(el)) return;
  el.classList.add('hidden');
  el.hidden = true;
  el.setAttribute('aria-hidden', 'true');
  fire(el, events.hidden);
}

/**
 * Wires the theme's own modal shells when Bootstrap is not driving them.
 *
 * A Bootstrap theme ships real `.modal` dialogs and lets Bootstrap's data-api
 * open them. The Tailwind theme ships a plain overlay that is toggled with the
 * `hidden` utility instead, and no Bootstrap is loaded on such a site, so a
 * click on `data-toggle="modal"` would otherwise do nothing. This binds the
 * same data attributes for dialogs that are NOT Bootstrap modals and dispatches
 * the `show/shown/hide/hidden.bs.modal` events the modal-form glue listens for,
 * so one theme file keeps working under both stacks. Bootstrap dialogs (they
 * carry the `modal` class) are left untouched for Bootstrap itself to handle.
 *
 * @param {Document|Element} root element the delegated listener is attached to
 */
export function bindModals(root = document) {
  if (!root || typeof root.addEventListener !== 'function') return;

  const dialogOf = (node) => node.closest && node.closest('[role="dialog"]');

  root.addEventListener('click', (event) => {
    const target = event.target;
    const source = target && target.closest ? target : (target && target.parentElement);
    if (!source || !source.closest) return;

    const opener = source.closest('[data-toggle="modal"]');
    if (opener) {
      const id = (opener.getAttribute('data-target') || '').replace(/^#/, '');
      const target = id ? (root.getElementById ? root.getElementById(id) : document.getElementById(id)) : null;
      if (target && !isBootstrapModal(target)) {
        event.preventDefault();
        showModal(target);
      }
      return;
    }

    const dismiss = source.closest('[data-dismiss="modal"]');
    if (dismiss) {
      const dialog = dialogOf(dismiss);
      if (dialog && !isBootstrapModal(dialog)) {
        event.preventDefault();
        hideModal(dialog);
      }
    }
  });

  // Escape closes the topmost visible non-Bootstrap dialog.
  root.addEventListener('keydown', (event) => {
    if (!event || event.key !== 'Escape') return;
    const dialogs = (root.querySelectorAll ? root.querySelectorAll('[role="dialog"]') : []);
    for (let i = dialogs.length - 1; i >= 0; i -= 1) {
      const dialog = dialogs[i];
      if (!dialog || isBootstrapModal(dialog)) continue;
      if (dialog.classList && dialog.classList.contains('hidden')) continue;
      if (dialog.getAttribute && dialog.getAttribute('aria-hidden') === 'true') continue;
      event.preventDefault();
      hideModal(dialog);
      return;
    }
  });
}
