/**
 * Builds a worker-facing manifest for a form config.
 *
 * Contract (generic, no form-name branching):
 * - id
 * - fields: flattened field defs, excluding `type: "widgets"`
 * - location / locationWidget: location widget metadata (when present)
 * - captcha: captcha widget metadata (when present)
 * - settings: form settings
 * - submit: { sendEmail }
 */

function isObject(v) {
  return v && typeof v === 'object' && !Array.isArray(v);
}

function pushField(out, field) {
  if (!isObject(field) || !field.name) return;
  if (field.type === 'widgets') return;
  out.push(field);
}

function walkRows(rows, out) {
  if (!Array.isArray(rows)) return;
  for (const row of rows) {
    if (!isObject(row)) continue;
    if (Array.isArray(row.fields)) {
      for (const field of row.fields) pushField(out, field);
    }
    if (Array.isArray(row.cols)) {
      for (const col of row.cols) {
        if (isObject(col) && Array.isArray(col.rows)) walkRows(col.rows, out);
      }
    }
  }
}

export function flattenFields(config) {
  const out = [];
  const steps = Array.isArray(config?.steps) ? config.steps : [];
  for (const step of steps) {
    if (isObject(step)) walkRows(step.rows, out);
  }
  return out;
}

function findWidget(config, widgetName) {
  const steps = Array.isArray(config?.steps) ? config.steps : [];
  for (const step of steps) {
    if (!isObject(step) || !Array.isArray(step.rows)) continue;
    const stack = [...step.rows];
    while (stack.length) {
      const row = stack.shift();
      if (!isObject(row)) continue;
      if (Array.isArray(row.fields)) {
        for (const field of row.fields) {
          if (isObject(field) && field.type === 'widgets' && field.widget === widgetName) return field;
        }
      }
      if (Array.isArray(row.cols)) {
        for (const col of row.cols) {
          if (isObject(col) && Array.isArray(col.rows)) stack.push(...col.rows);
        }
      }
    }
  }
  return null;
}

function pickLocation(locationWidget) {
  if (!isObject(locationWidget)) return null;
  const fields = Array.isArray(locationWidget.fields) ? locationWidget.fields : [];
  const names = fields
    .filter((f) => isObject(f) && typeof f.name === 'string')
    .map((f) => f.name);
  return {
    widget: locationWidget.name || 'location_widget',
    fields: names,
  };
}

function pickCaptcha(captchaWidget, config) {
  const captcha = isObject(config?.captcha) ? { ...config.captcha } : {};
  if (isObject(captchaWidget)) {
    if (captchaWidget.name) captcha.field = captchaWidget.name;
    if (captchaWidget.action) captcha.action = captchaWidget.action;
    if (captchaWidget.sitekey) captcha.sitekey = captchaWidget.sitekey;
  }
  return Object.keys(captcha).length ? captcha : null;
}

export function buildFormManifest(config) {
  if (!isObject(config)) throw new Error('form config must be an object');
  if (typeof config.id !== 'string' || !config.id) throw new Error('form config.id is required');

  const locationWidget = findWidget(config, 'location');
  const captchaWidget = findWidget(config, 'captcha');
  const location = pickLocation(locationWidget);
  const captcha = pickCaptcha(captchaWidget, config);

  const manifest = {
    id: config.id,
    fields: flattenFields(config),
    settings: isObject(config.settings) ? config.settings : {},
    submit: {
      sendEmail: config?.submit?.sendEmail !== false,
    },
  };

  if (locationWidget) manifest.locationWidget = locationWidget;
  if (location) manifest.location = location;
  if (captcha) manifest.captcha = captcha;

  return manifest;
}