/**
 * Modal profile of the shared form boot: lifecycle, status and notice hooks.
 * Discovery, mount, controller/binder, async checks and the submit pipeline are
 * owned by form-runtime.js; ids and selectors come from behavior or neutral
 * data-* hooks, with derived ids as the only compatibility fallback.
 */

import { CAPTCHA_REQUIRED_TEXT } from './data.js';
import { buildJsonPayload } from './submit.js';
import { setupWidgets } from './widget-glue.js';
import { hideModal } from './modals.js';
import {
  bootForm, captchaAction, captchaEnabled, captchaSelector, captchaSolved, captchaTokenKey,
  ensureStatusEl, ensureSubmitButton, escapeSelector, findAction, findNode,
  findNodes, findWidgets, queryAll, resetFormState, setActionState, wireActions,
  wireSubmit,
} from './form-runtime.js';

const GENERIC_ERROR_TEXT = 'На жаль, сталася помилка. Спробуйте ще раз пізніше.';

/**
 * Theme-neutral visibility: the `hidden` property is honoured by Bootstrap and
 * Tailwind alike. Both class vocabularies are kept in sync (`d-none` for the
 * MOD-20 site workaround, `hidden` for Tailwind configs), so a status node
 * needs no theme-specific CSS.
 */
function setVisible(node, visible) {
  if (!node) return;
  node.hidden = !visible;
  if (node.classList) {
    if (visible) node.classList.remove('d-none', 'hidden');
    else node.classList.add('d-none', 'hidden');
  }
}

function modalBehavior(config) {
  const behavior = (config && config.behavior) || {};
  return {
    modal: behavior.modal,
    seed: behavior.seed,
    success: behavior.success || {},
    reset: behavior.reset !== false,
    submit: behavior.submit,
    status: behavior.status || {},
    notice: behavior.notice,
    retry: behavior.retry,
    retryNotice: behavior.retryNotice,
    events: behavior.events || {},
    timestamp: behavior.timestamp || (config.settings && config.settings.timestampField) || 'timestamp',
  };
}

export const modalProfile = {
  mode: 'modal',
  payloadEncoding: 'json',
  submitMethod: (config) => (config.submit && config.submit.method) || 'POST',
  controllerOpts: () => ({}),
  setup: (ctx) => setupModal(ctx),
};

/** Thin compatibility wrapper: the shared engine does all the discovery. */
export function bootModal(root, opts = {}) {
  return bootForm(root, { ...opts, mode: 'modal', profile: modalProfile });
}

function setupModal(ctx) {
  const {
    root, name, config, form, controller, data, state, endpoint,
    Captcha, fetchImpl, later, now, opts,
  } = ctx;

  const jq = opts.jQuery !== undefined
    ? opts.jQuery
    : (typeof window !== 'undefined' ? window.jQuery || null : null);
  const behavior = modalBehavior(config);
  const qsa = (selector, scope = form) => queryAll(scope, selector);

  // The same widgets the page profile uses are mounted from the config. The
  // modal keeps ownership of its own captcha lifecycle, actions and response
  // presentation; the glue supplies widget state and the shared submit hooks.
  const widgets = setupWidgets(ctx, { wireSubmit: false, wireActions: false, captcha: false });
  const widgetHooks = widgets.extras.submitHooks;

  // Derived ids are the only fallback; no production form name is baked in.
  const fallback = (suffix) => [`${name}-${suffix}`];
  const findIn = (scope, selectors, ids) => findNode(scope, selectors, ids);
  const findModalNode = (selectors, ids) =>
    findIn(form, selectors, ids) || findIn(root, selectors, ids);

  const errorSelectors = [behavior.status.error, '[data-form-error]'].filter(Boolean);
  const successSelectors = [behavior.status.success, '[data-form-success]'].filter(Boolean);
  const noticeSelectors = [behavior.notice, '[data-form-notice]'].filter(Boolean);
  const retryNoticeSelectors = [behavior.retryNotice, '[data-form-captcha-retry]'].filter(Boolean);
  const retrySelectors = [behavior.retry, '[data-captcha-retry]'].filter(Boolean);
  const submitSelectors = [behavior.submit, '[data-form-submit]'].filter(Boolean);

  const errorEl = () => findModalNode(errorSelectors, fallback('error'));
  const ensureErrorEl = () => errorEl() || ensureStatusEl(form, 'error');
  const successEl = () => findModalNode(successSelectors, fallback('success'));
  const noticeEl = () => findModalNode(noticeSelectors, fallback('local-notice'));
  const retryNoticeEl = () => findModalNode(retryNoticeSelectors, fallback('captcha-retry'));
  const retryBtnEl = () => findModalNode(retrySelectors, fallback('captcha-retry-btn'));

  const errors = (config.submit && config.submit.errors) || {};
  const errorCopy = (code, fallbackText) => (code && errors[code]) || fallbackText;
  const responseError = (body) => {
    if (!body) return GENERIC_ERROR_TEXT;
    if (body.message || body.error) return String(body.message || body.error);
    if (body.code) return errorCopy(body.code, String(body.code));
    return GENERIC_ERROR_TEXT;
  };

  const showError = (message) => {
    const err = ensureErrorEl();
    if (!err) return;
    if (message !== undefined && message !== null && message !== '') err.textContent = String(message);
    else if (message === '') {
      if (!err.getAttribute('data-default-text')) err.setAttribute('data-default-text', err.textContent || '');
      const def = err.getAttribute('data-default-text');
      if (def) err.textContent = def;
    }
    setVisible(err, true);
  };
  const hideError = () => {
    setVisible(errorEl(), false);
  };
  const hideSuccess = () => {
    setVisible(successEl(), false);
  };
  const showSuccess = () => {
    setVisible(successEl() || ensureStatusEl(form, 'success'), true);
  };

  // Prefill generic page context (behavior.seed) and keep hidden fields in sync.
  const pageNode = root.getElementById
    ? root.getElementById(behavior.seed || `${name}-page`)
    : findIn(root, [`#${escapeSelector(behavior.seed || `${name}-page`)}`]);
  let page = {};
  if (pageNode) {
    try { page = JSON.parse(pageNode.textContent) || {}; } catch { page = {}; }
  }

  const seedInputs = (overwrite) => {
    for (const [key, value] of Object.entries(page)) {
      if (value === undefined || value === null) continue;
      for (const input of qsa(`[name="${escapeSelector(key)}"]`)) {
        if (!input) continue;
        if (!overwrite && input.value !== '' && input.value !== undefined && input.value !== null) continue;
        input.value = String(value);
      }
    }
  };
  seedInputs(false);

  const timestampInput = behavior.timestamp
    ? form.querySelector(`[name="${escapeSelector(behavior.timestamp)}"]`)
    : null;
  const stamp = () => { if (timestampInput) timestampInput.value = String(now()); };
  stamp();

  // ------------------------------------------------------------- captcha -----

  const captchaFields = findWidgets(config, 'captcha');
  const captchaWatchTimers = {};

  const enabled = () => captchaEnabled(Captcha);
  const captchaLocal = () => Boolean(Captcha && (
    typeof Captcha.isLocal === 'function' ? Captcha.isLocal() : Captcha.isLocal
  ));

  const controllerSolved = (field) => captchaSolved(form, Captcha, field);

  const syncCaptchaState = (field) => {
    if (!Captcha || captchaLocal() || !enabled()) {
      controller.setCaptchaSolved(field.name, true);
      return;
    }
    const selector = captchaSelector(field);
    if (controllerSolved(field)) {
      controller.setCaptchaSolved(field.name, true);
      controller.setCaptchaToken(field.name, Captcha.token ? (Captcha.token(selector) || '') : '');
    } else {
      controller.setCaptchaSolved(field.name, false);
      controller.setCaptchaToken(field.name, '');
    }
  };

  const watchCaptchaToken = (field) => {
    const key = field.name;
    if (captchaWatchTimers[key]) return;
    let ticks = 0;
    const poll = () => {
      captchaWatchTimers[key] = null;
      ticks += 1;
      if (controllerSolved(field)) {
        syncCaptchaState(field);
        return;
      }
      if (ticks < 100) captchaWatchTimers[key] = later(poll, 250);
    };
    captchaWatchTimers[key] = later(poll, 250);
  };

  const stopCaptchaWatch = () => {
    for (const key of Object.keys(captchaWatchTimers)) {
      if (captchaWatchTimers[key]) clearTimeout(captchaWatchTimers[key]);
      delete captchaWatchTimers[key];
    }
  };

  for (const field of captchaFields) syncCaptchaState(field);

  const isCaptchaBlocked = () => {
    if (!enabled()) return false;
    return captchaFields.some((field) => !controllerSolved(field));
  };

  const mountCaptcha = () => {
    if (!Captcha || !captchaFields.length) return;
    for (const field of captchaFields) {
      const selector = captchaSelector(field);
      const action = captchaAction(field, config, name);
      const retryNotice = retryNoticeEl();
      if (captchaLocal()) {
        controller.setCaptchaSolved(field.name, true);
        const notice = noticeEl();
        setVisible(notice, true);
        continue;
      }
      controller.setCaptchaSolved(field.name, false);
      controller.setCaptchaToken(field.name, '');
      const notice = noticeEl();
      setVisible(notice, false);
      setVisible(retryNotice, false);
      if (typeof window === 'undefined' || typeof window.turnstile === 'undefined') {
        later(mountCaptcha, 250);
        return;
      }
      let mounted = false;
      try {
        Captcha.mount(selector, action, () => {
          if (!mounted) {
            mounted = true;
            later(mountCaptcha, 700);
            return;
          }
          setVisible(retryNotice, true);
          showError('Не вдалося завантажити перевірку.');
        });
        mounted = true;
        watchCaptchaToken(field);
      } catch {
        later(mountCaptcha, 700);
      }
    }
  };

  const unmountCaptcha = () => {
    if (!Captcha) return;
    stopCaptchaWatch();
    for (const field of captchaFields) {
      try { if (Captcha.unmount) Captcha.unmount(captchaSelector(field)); } catch { /* noop */ }
    }
  };

  // ------------------------------------------------------- modal lifecycle ----

  // The neutral hook wins, then the config's legacy selector, then a generated
  // button. A valid modal config can therefore submit without any baked id.
  const submitBtn = findAction(root, config, 'submit') ||
    findModalNode(submitSelectors, fallback('submit')) ||
    ensureSubmitButton(form, config, config.theme);

  const restoreSubmit = () => {
    if (!submitBtn) return;
    setActionState(submitBtn, 'idle', config);
    setVisible(submitBtn, true);
  };

  const setGroupsVisible = (visible) => {
    for (const group of qsa('[data-field-group]')) setVisible(group, visible);
  };

  const resetForm = () => {
    resetFormState(ctx);
    stamp();
    hideError();
    hideSuccess();
    form.classList.remove('was-validated');
    widgets.extras.resetWidgets();
    setGroupsVisible(true);
    setVisible(noticeEl(), false);
    setVisible(retryNoticeEl(), false);
    seedInputs(true);
    for (const field of captchaFields) syncCaptchaState(field);
    restoreSubmit();
    if (ctx.shared) ctx.shared.syncCounters();
  };

  const onModalEvent = (modalEl, eventName, handler) => {
    if (!modalEl) return;
    if (jq && typeof jq === 'function') {
      const wrapped = jq(modalEl);
      if (wrapped && wrapped.on) { wrapped.on(eventName, handler); return; }
    }
    modalEl.addEventListener(eventName, handler);
  };

  let modalEl = behavior.modal
    ? findModalNode([behavior.modal], [`${name}Modal`])
    : null;
  if (!modalEl && form.closest) modalEl = form.closest('.modal');
  const events = {
    show: behavior.events.show || 'show.bs.modal',
    shown: behavior.events.shown || 'shown.bs.modal',
    hide: behavior.events.hide || 'hide.bs.modal',
    hidden: behavior.events.hidden || 'hidden.bs.modal',
  };
  if (modalEl) {
    // bindModals() has no config; publish the names on the dialog so open,
    // dismiss and Escape emit the same events the glue listens to.
    modalEl.setAttribute('data-form-modal-events', JSON.stringify(events));
    onModalEvent(modalEl, events.show, () => { if (behavior.reset) resetForm(); });
    onModalEvent(modalEl, events.shown, mountCaptcha);
    onModalEvent(modalEl, events.hidden, unmountCaptcha);
  }

  const retryBtn = retryBtnEl();
  if (retryBtn) retryBtn.addEventListener('click', mountCaptcha);

  // Reset/cancel are opt-in actions: they exist when the config declares a
  // selector or the markup carries the neutral hook. The submit action is
  // always present (generated when necessary) and is wired by wireSubmit.
  wireActions(ctx, {
    reset: () => { if (behavior.reset) resetForm(); },
    cancel: () => {
      if (!modalEl) return;
      if (jq && typeof jq === 'function') {
        const wrapped = jq(modalEl);
        if (wrapped && typeof wrapped.modal === 'function') {
          wrapped.modal('hide');
          return;
        }
      }
      if (modalEl.classList && modalEl.classList.contains('modal')) {
        // Bootstrap dialogs are never hidden by this helper; without jQuery the
        // configured hide event is still the only lifecycle the page can see.
        const view = modalEl.ownerDocument && modalEl.ownerDocument.defaultView;
        const CustomEventCtor = (view && view.CustomEvent) ||
          (typeof CustomEvent !== 'undefined' ? CustomEvent : Event);
        modalEl.dispatchEvent(new CustomEventCtor(events.hide, { bubbles: true }));
        return;
      }
      // Without Bootstrap, a bare `hide` event leaves the Tailwind overlay
      // visible. The shared helper applies hidden/aria-hidden and emits the
      // full hide -> hidden lifecycle; Bootstrap still goes through jQuery.
      hideModal(modalEl);
    },
  }, modalEl || root);

  const applySuccessHooks = () => {
    for (const node of findNodes(root, behavior.success.hide)) setVisible(node, false);
    for (const node of findNodes(root, behavior.success.show)) setVisible(node, true);
  };

  // --------------------------------------------------------------- submit -----

  let failed = false;

  const modalBefore = () => {
    failed = false;
    for (const field of captchaFields) syncCaptchaState(field);
    if (isCaptchaBlocked()) {
      showError(errorCopy('E_CAPTCHA_REQUIRED', CAPTCHA_REQUIRED_TEXT));
      form.classList.add('was-validated');
      return false;
    }
    form.classList.remove('was-validated');
    return true;
  };

  const modalTokens = (c) => {
    const tokens = {};
    for (const field of captchaFields) {
      const key = captchaTokenKey(field, config);
      const token = Captcha && Captcha.token ? (Captcha.token(captchaSelector(field)) || '') : '';
      tokens[key] = token;
      if (token) controller.setCaptchaToken(field.name, token);
    }
    return tokens;
  };

  const jsonRequest = (tokens) => {
    const primary = captchaFields[0];
    const primaryToken = primary ? (tokens[captchaTokenKey(primary, config)] || '') : '';
    const payload = buildJsonPayload(form, controller, primaryToken);
    for (const [key, value] of Object.entries(tokens)) payload[key] = value;
    return {
      url: form.getAttribute('action') || endpoint,
      init: {
        method: config.submit.method || 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    };
  };

  wireSubmit(ctx, {
    triggers: () => [submitBtn].filter(Boolean),
    actions: () => [submitBtn].filter(Boolean),
    before: (c) => {
      if (widgetHooks.before && widgetHooks.before(c) === false) return false;
      return modalBefore();
    },
    invalid: (c) => {
      if (widgetHooks.invalid) widgetHooks.invalid(c);
      form.classList.add('was-validated');
    },
    guards: (c) => (widgetHooks.guards ? widgetHooks.guards(c) !== false : true),
    tokens: (c) => ({ ...((widgetHooks.tokens && widgetHooks.tokens(c)) || {}), ...modalTokens(c) }),
    request: (c, tokens) => {
      const shared = widgetHooks.request ? widgetHooks.request(c, tokens) : null;
      if (!shared) return jsonRequest(tokens);
      return { ...shared, url: form.getAttribute('action') || shared.url };
    },
    busy: (c) => { if (widgetHooks.busy) widgetHooks.busy(c); },
    response: (c, ok, body) => {
      if (!ok || !body || !body.success) {
        failed = true;
        if (controller.setServerErrors && body && body.errors) controller.setServerErrors(body.errors);
        hideSuccess();
        showError(responseError(body));
        if (Captcha && body && String(body.code || '').indexOf('E_CAPTCHA') === 0) {
          setVisible(retryNoticeEl(), true);
        }
        return;
      }
      setGroupsVisible(false);
      setVisible(noticeEl(), false);
      showSuccess();
      setVisible(submitBtn, false);
      applySuccessHooks();
    },
    error: () => { failed = true; },
    finish: (c) => {
      if (widgetHooks.finish) widgetHooks.finish(c);
      if (failed) restoreSubmit();
    },
  });

  // `state` is shared with the runtime; the modal keeps its own lifecycle flags
  // in the DOM, but exposing the reference keeps the handle shape consistent.
  void state;

  return {
    subscribe: widgets.subscribe,
    extras: {
      refetchAddress: widgets.extras.refetchAddress,
      resetWidgets: widgets.extras.resetWidgets,
    },
    form,
    controller,
    binder: ctx.binder,
    reset: resetForm,
    mountCaptcha,
    unmountCaptcha,
    config,
    name,
    data,
  };
}
