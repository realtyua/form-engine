# Config Reference

Complete reference for the Form Engine YAML configuration schema (version 1).

The schema is defined in [`schema/form-config.schema.json`](../schema/form-config.schema.json). Validate any config with:

```sh
node tools/validate-config.mjs _data/your-form.yml --strict
```

---

## Top-Level Structure

```yaml
version: 1                    # Required. Schema major version (const: 1)
id: "my-form"                 # Required. Stable form identity [a-z][a-z0-9_-]*
theme: "bootstrap4"           # Optional. "bootstrap4" | "tailwind" (default: bootstrap4)
settings: {}                  # Required. Form-wide defaults
steps: []                     # Required. Ordered wizard steps (min 1)
submit: {}                    # Optional. Submit endpoint & behavior
behavior: {}                  # Optional. Page vs modal mode
chrome: {}                    # Optional. Wizard copy overrides
rates: {}                     # Optional. Currency rates for price_info widget
captcha: {}                   # Optional. Turnstile settings
assets: {}                    # Optional. Script/style paths
```

---

## `settings` — Form-Wide Defaults

All keys optional. Any key can be overridden per-field.

| Key | Type | Description |
|-----|------|-------------|
| `title` | string | Form title (rendered in chrome) |
| `description` | string | Form description (markdown supported) |
| `class` | string | Extra class on the `<form>` element |
| `pattern` | string | Default regex pattern for text-like fields |
| `patternMessage` | string | Default message when pattern fails |
| `submit` | object | Submit endpoint defaults (see `submit` below) |
| `mapIconPath` | string | Base path for Leaflet marker icons; the map widget can override it with `iconPath` |
| `feedback` | object | Default validation copy |
| `validation` | object | Per-key default messages (legacy key, empty in current configs) |
| `required` | object | Required marker defaults |

### `settings.feedback`

```yaml
feedback:
  valid: "Виглядає добре!"           # Default valid hint
  invalid: "Будь ласка, перевірте"   # Default invalid hint
  pattern: "Неприпустимі символи"    # Default pattern failure
  email: "Невірний email"            # Default email format failure
  compare: "Значення не співпадають" # Default cross-field comparison failure
```

### `settings.required`

```yaml
required:
  marker: "*"                        # Required marker character
  tooltip: "Це поле обов'язкове"     # Tooltip on marker
  message: "Будь ласка, заповніть"   # Default required message
  class: "text-danger small"         # CSS class for marker
```

---

## `steps` — Wizard Steps

Array of step objects. Every submittable field must be reachable from here.

```yaml
steps:
  - id: "start"                     # Required. Step identifier [a-z][a-z0-9_]*
    title: "Початок"                # Optional. Step title (shown in chrome)
    class: "h4 text-primary"        # Optional. CSS class on step title
    rows: []                        # Required. Layout rows (min 1)
```

### `rows` — Layout Rows

Each row is either a **field row** (has `fields`) or a **column split** (has `cols`).

#### Field Row

```yaml
rows:
  - class: "row mb-3"               # Optional. CSS class (Bootstrap grid tokens)
    auto: false                     # Optional. Auto-distribute visible fields
    fields:                         # Required when not using cols
      - name: "email"               # Required. Field name (submission key)
        type: "email"               # Required. Field type (see Field Types)
        # ... field options
```

#### Column Split Row

```yaml
rows:
  - class: "row"
    cols:
      - class: "col-12 col-md-6"    # Required. Bootstrap column class
        rows:                       # Required. Nested rows inside this column
          - fields: [...]
```

**Auto rows** (`auto: true`): The renderer distributes visible fields evenly across breakpoints, ignoring each field's `col` setting.

---

## Field Types

All fields require `name` and `type`. Additional keys vary by type.

### Text-Like Fields

| Type | Description | Specific Keys |
|------|-------------|---------------|
| `text` | Single-line text | `placeholder`, `minlength`, `maxlength`, `pattern`, `spellcheck`, `autocomplete`, `autocapitalize`, `prepend`, `append` |
| `tel` | Telephone input | Same as `text` |
| `email` | Email input | Same as `text` |
| `number` | Numeric input | `min`, `max`, `step`, `placeholder`, `prepend`, `append` |
| `textarea` | Multi-line text | `rows` (default 4), `placeholder`, `minlength`, `maxlength`, `spellcheck` |

**Common keys for text-like:**
- `required`: `true` \| `false` \| conditional object
- `readonly`: `true` \| `false` \| conditional object
- `depends`: Visibility conditions (see Conditions)
- `label`: Label object or string
- `helper`: Help text below control
- `placeholder`: Placeholder text
- `feedback`: Per-field validation copy override
- `validation`: Per-field validation message defaults
- `col`: Bootstrap grid class (e.g., `col-12 col-md-6`)
- `class`: Extra CSS class on field wrapper
- `value`: Default value (string, number, boolean, object, array, null)

### Select Fields

| Type | Description | Specific Keys |
|------|-------------|---------------|
| `select` | Dropdown select | `options` (required), `placeholder`, `multiple`, `size` |
| `radio` | Radio button group | `options` (required) |
| `checkbox` | Single checkbox | — |
| `checkbox_group` | Multiple checkboxes as toggle buttons | `options` (required), `variant` (primary/secondary/success/danger/warning/info/light/dark) |

**Options format:**
```yaml
options:
  - value: "val1"
    label: "Label 1"
  - value: "val2"
    label: "Label 2"
```

### Composite Fields

| Type | Description | Specific Keys |
|------|-------------|---------------|
| `autocomplete` | Search + select combo | `data` (URL or array), `mode` (auto/search/select), `threshold`, `minChars`, `maxResults`, `datas` (for dependent sources) |
| `file` | File upload | `accept`, `multiple`, `file` (object: `minFiles`, `maxFiles`, `maxSize`, `infoLine`) |
| `widgets` | Built-in complex widgets | `widget` (required: `captcha` \| `location` \| `map` \| `price_info`), widget-specific config |

#### `widgets` — `captcha`

```yaml
- name: "captcha"
  type: "widgets"
  widget: "captcha"
  theme: "light"              # light | dark | auto
  size: "normal"              # normal | compact
  appearance: "always"        # always | execute | interaction-only
```

#### `widgets` — `location`

Cascading location selector (oblast → raion → hromada → settlement).

```yaml
- name: "location_widget"
  type: "widgets"
  widget: "location"
  data: "/assets/data/all.json"
  settings:
    method: "two"             # "one" | "two" (ancestor fill behavior)
  fields:
    - name: "oblast"
      parent: null
      children: "raion"
      label: "Область"
      placeholder: "Введіть назву області..."
      required: true
      mode: "auto"
      threshold: 15
      minChars: 2
      maxResults: 6
      pattern: "^[А-Яа-яІіЇїЄєҐґ\\s\\-']+$"
    - name: "raion"
      parent: "oblast"
      children: "hromada"
      # ...
```

#### `widgets` — `map`

Leaflet map picker.

```yaml
- name: "map_widget"
  type: "widgets"
  widget: "map"
  height: 420                 # Optional. Desktop height (mobile 280px default)
  iconPath: "/assets/css/images/"  # Optional. Leaflet marker icon base path; overrides settings.mapIconPath
```

Leaflet's marker icon path comes from `settings.mapIconPath` or the widget's
`iconPath`. The runtime never hard-codes an assets directory, so renaming the
config field or moving the icons needs no glue change.

#### `widgets` — `price_info`

Shows price per m², converted currencies.

```yaml
- name: "price_info_widget"
  type: "widgets"
  widget: "price_info"
  depends:
    - field: "surface"
      value: ">0"
    - field: "price"
      value: ">0"
```

### Content Types (Non-Input)

These render markup only, no form control.

| Type | Description | Specific Keys |
|------|-------------|---------------|
| `heading` | Heading element | `level` (1-6, default 2), `markdown` |
| `paragraph` | Paragraph | `markdown` |
| `list` | Unordered/ordered list | `tag` (ul/ol, default ul), `items` (array of strings or `{text, markdown}`), `markdown` |
| `alert` | Alert box | `variant` (primary/secondary/success/danger/warning/info/light/dark), `dismissible`, `markdown` |
| `badge` | Inline badge | `variant`, `pill` (rounded), `markdown` |
| `image` | Image figure | `src` (required), `alt`, `caption`, `markdown` |
| `raw` | Trusted HTML | `html` (required) |

### `hidden` Field

Hidden input, value usually set at runtime by page glue.

```yaml
- name: "uid"
  type: "hidden"
  value: ""                   # Runtime fills this
```

---

## Conditions (`depends`, `required`, `readonly`, etc.)

Conditions control visibility, required state, and conditional copy.

### Single Condition

```yaml
depends:
  - field: "action_type"      # Required. Field name to watch
    values: ["sell", "rent"]  # Equality: field value in this array
    # OR
    value: ">0"               # Comparison: >0, <10, >=5, <=100, ==val, !=val
    # OR
    except: ["land"]          # Negation: field value NOT in this array
    logic: "and"              # How to combine with siblings (and/or)
    text: "Custom copy"       # Per-condition label/help override
    when:                     # Gate: this condition only counts while nested holds
      field: "other_field"
      values: ["yes"]
```

### Condition List

A field can have multiple conditions (array) or a single condition (object). The default logic between siblings is `and`.

```yaml
# Multiple conditions (all must pass by default)
depends:
  - field: "action_type"
    values: ["sell"]
  - field: "property_type"
    except: ["land"]

# Conditional required
required:
  - field: "action_type"
    values: ["rent"]
```

### Conditional Text (Labels, Helpers, Messages)

Any `label`, `helper`, `placeholder`, or validation message can be conditional:

```yaml
label:
  text: "Default label"
  depends:
    - field: "property_type"
      values: ["room"]
      text: "Кількість місць"
  markdown: true
```

Or the shorthand (array of conditions, first match wins):

```yaml
label:
  - field: "property_type"
    values: ["room"]
    text: "Кількість місць"
  - text: "Default label"
```

---

## `submit` — Endpoint & Payload

```yaml
submit:
  action: "/api/submit"       # Optional. Explicit endpoint URL (highest priority)
  method: "POST"              # POST | PUT | PATCH (default: POST)
  endpoint: "/worker"         # Worker route (internal)
  captcha:
    widget: "turnstile"
    action: "submit"
    token: ""
    sitekey: "0x4AAAAAAA"
  success: "/thank-you"       # Redirect on success
  error: "/error"             # Redirect on error
  encoding: "json"            # json | multipart (see precedence below)
  response: "success"         # success | errors (how to read worker reply)
  sendEmail: true             # Manifest flag for worker: send email for real submissions (default: true)
  errors:                     # Worker code → user message map
    "1001": "Це оголошення вже існує"
    "1002": "Перевірте телефон"
```

`submit.encoding` selects the request body for both profiles. An explicit
`json` or `multipart` value wins; without it, any `file` field or `file*` widget
forces `multipart`, and otherwise the historical profile default applies
(`multipart` for `page`, `json` for `modal`). Choose the format in the config
when the same form must keep one payload contract in both modes.

### Endpoint resolution (adapter-side)

The form config stays site-agnostic. Adapters resolve the submit endpoint by convention (no per-form name list):

1. `config.submit.action` (highest priority).
2. Site key matching the form id: `addRentEndpoint` / `add_rent_endpoint` -> `add-rent` (camelCase `...Endpoint` or snake_case `..._endpoint`, normalized to kebab-case id).
3. `site.defaultFormEndpoint` (or `default_form_endpoint`) as fallback for any form.
4. Legacy default: `demo` falls back to `/api/demo` when no explicit/default endpoint is configured.

The Eleventy adapter resolves keys dynamically from site config; the Jekyll plugin uses the same `<name>_endpoint` convention.

### Worker manifest

The engine can publish a worker-facing manifest per form config:

- `tools/form-manifest.mjs` exports `buildFormManifest(config)` (pure).
- `tools/form-manifests.mjs` generates `<out-dir>/forms/<id>.json` for all valid form configs and keeps `<out-dir>/form-config.json` as a legacy alias for `add-property`.

Manifest shape: `id`, `fields` (flattened, without `type: "widgets"`), `location` / `locationWidget` (when present), `captcha` (when present), `settings`, `submit.sendEmail` (defaults to `true`).

Eleventy adapter writes manifests only when `opts.manifestsDir` is passed explicitly. Jekyll/CI can call `node tools/form-manifests.mjs --data-dir <dir> --out-dir <dir>` (or the Jekyll wrapper `adapters/jekyll/tools/gen-form-manifests.mjs`).

---

## `behavior` — Page vs Modal

```yaml
behavior:
  mode: "page"                # page | modal (default: page)
  modal: "#my-modal"          # CSS selector of modal element (modal mode)
  seed: "form-data-island"    # JSON island ID for hidden field seeds (modal)
  reset: true                 # Reset form on the modal show event (default: true)
  timestamp: "timestamp"      # Field name refreshed on reset
  submit: "#my-submit"        # Legacy submit override; prefer actions.submit
  actions:                    # Action controls (selector or list of selectors)
    submit: "#my-submit"      # Default: [data-form-action="submit"], [data-form-submit], [data-submit], type=submit
    reset: "#my-reset"        # Default: [data-form-action="reset"], [data-form-reset], type=reset
    cancel: "#my-cancel"      # Default: [data-form-action="cancel"], [data-form-cancel], [data-dismiss="modal"]
    retry: "#my-retry"        # Default: [data-form-action="retry"], [data-submit-retry], [data-captcha-retry]
  status:
    error: "#my-error"        # Default: [data-form-error]
    success: "#my-success"    # Default: [data-form-success]
  notice: "#my-notice"        # Local/notice node (default: [data-form-notice])
  retry: "#my-retry"          # Captcha retry trigger (default: [data-captcha-retry])
  retryNotice: "#my-retry-note"  # Default: [data-form-captcha-retry]
  events:                     # Lifecycle events on the modal element
    show: "show.bs.modal"
    shown: "shown.bs.modal"
    hide: "hide.bs.modal"     # Fired by the cancel/close action
    hidden: "hidden.bs.modal"
  success:
    hide: "#my-modal"         # Selector or list of selectors to hide on success
    show: "#success-toast"    # Selector or list of selectors to show on success
```

`behavior.mode` is the **only** profile dispatch. `app.js` is the single browser
entry: it discovers every `*-config` island and starts the shared boot in
`form-runtime.js`, which selects the page or modal profile. No form name, config
filename, field name or selector participates in that choice.

Every hook is optional. The neutral DOM contract is enough for a new config:
`[data-form-action="submit|reset|cancel|retry"]` for actions and
`[data-form-error]`, `[data-form-success]`, `[data-form-notice]` for status. The
older hooks (`[data-form-submit]`, `[data-submit]`, `[data-submit-retry]`,
`[data-captcha-retry]`, `button[type="submit"]`) still resolve, and `behavior.actions`
overrides them per form. A modal without any submit markup gets a generated
button; page chrome already ships the wizard actions. Both profiles expose the
same shared action states (`disabled`, `aria-busy`, `data-action-state`,
`[data-action-label]`, `[data-action-busy]`) for loading/success/error/retry.

For modal mode, `[data-dismiss="modal"]` (close button and backdrop) and Escape
close a non-Bootstrap dialog through the shared `runtime/modals.js` lifecycle:
`hide` -> `hidden`, `hidden`/`aria-hidden` applied. The same event names are
published on the dialog from `behavior.events`, so custom names work for open,
dismiss and Escape. Bootstrap dialogs keep their jQuery/Bootstrap lifecycle.
Status blocks, notices, submit controls and field groups are toggled with the
theme-neutral `hidden` property (the legacy `d-none` class stays in sync), so
the same config shows success/error in both Tailwind and Bootstrap without
site-specific CSS. A site that already finishes the hide on the `hide` event
(such as the MOD-20 workaround) will not get a duplicate `hidden` event.

Widget capabilities are profile-independent as well. `location`,
`autocomplete`, `map`, `price_info`, file inputs and wizard navigation are
mounted from the config by the shared widget glue in both modes; the profile
only owns its lifecycle, status presentation and captcha mounting. Widget ids,
data paths and selectors are derived from the config or neutral `data-*`
hooks, so the same config can be moved between `page` and `modal` without a
runtime change. A map widget's picker id, for example, is derived from its
`element_id`/`name` plus `-picker`.

The legacy `notify-*` IDs are a compatibility fallback for the existing notify
form, not a requirement. Captcha fields stay config-driven: `element_id`/`name`,
`action` (or `submit.captcha.action`) and `token` (or `submit.captcha.token`).

---

## `chrome` — Wizard Copy Overrides

Site adapter supplies defaults; config overrides per form.

```yaml
chrome:
  previous: "Попереднє"
  next: "Наступне"
  submit: "Надіслати"
  sending: "Надсилаю"
  successTitle: "Оголошення надіслано"
  successText: "Дякуємо!"
  errorTitle: "Не вдалося надіслати"
  errorCode: "Код помилки"
  retry: "Спробувати ще раз"
  close: "Закрити"
  actions:                # Labels for controls the engine generates
    submit: "Надіслати"
    reset: "Скинути"
    cancel: "Закрити"
    retry: "Спробувати ще раз"
```

---

## `rates` — Currency Rates

Used by `price_info` widget.

```yaml
rates:
  usd: 41.50
  eur: 45.20
  nbu: 41.30
```

---

## `captcha` — Turnstile Settings

```yaml
captcha:
  enabled: true
  sitekey: "0x4AAAAAAA"
  language: "uk"
  retryInterval: 5000
  maxRetries: 3
  localHosts:
    - "localhost"
    - "127.0.0.1"
```

---

## `assets` — Script/Style Paths

Override where the baked page finds its assets.

```yaml
assets:
  base: "/assets/js/form-engine/"
  script: "app.js"
  captchaScript: "https://challenges.cloudflare.com/turnstile/v0/api.js"
  style: "form-engine.css"
  leafletCss: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css"
  leafletJs: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"
```

---

## Validation Rules (Per-Field)

Fields can have a `validation` object (same shape as `messages` in schema):

```yaml
validation:
  required: "Це поле обов'язкове"
  pattern: "Тільки цифри"
  min: "Мінімум {min}"
  max: "Максимум {max}"
  minlength: "Мінімум {min} символів"
  maxlength: "Максимум {max} символів"
  minFiles: "Мінімум {min} файлів"
  maxFiles: "Максимум {max} файлів"
  maxSize: "Файл не може бути більшим за {limit}"
  compare:
    - field: "confirm_email"
      operator: "=="
      message: "Email не співпадають"
```

---

## Cross-Field Comparison (`validation.compare`)

```yaml
validation:
  compare:
    - field: "surface_live"           # Single field
      operator: "<="
      message: "Житлова не може бути більше за загальну"
    - field: ["surface_live", "surface_kitchen"]  # Sum of fields
      operator: "<="
      message: "Сума частин не може перевищувати загальну"
```

Operators: `<`, `<=`, `>`, `>=`, `==`, `!=`

---

## Complete Example: Minimal Form

```yaml
version: 1
id: "contact"
theme: "tailwind"
settings:
  feedback:
    valid: "OK"
    invalid: "Перевірте"
  required:
    marker: "*"
steps:
  - id: "main"
    title: "Контакти"
    rows:
      - class: "row"
        fields:
          - name: "email"
            type: "email"
            required: true
            label: "Email"
            placeholder: "you@example.com"
            col: "col-12"
          - name: "message"
            type: "textarea"
            required: true
            label: "Повідомлення"
            placeholder: "Ваш текст..."
            col: "col-12"
            rows: 5
submit:
  action: "/api/contact"
  method: "POST"
```

---

## Complete Example: Multi-Step with Conditions

```yaml
version: 1
id: "property"
theme: "bootstrap4"
settings:
  title: "Додати нерухомість"
  feedback:
    valid: "Виглядає наче все добре!"
    invalid: "Будь ласка, заповніть це поле дійсними даними"
steps:
  - id: "type"
    title: "Тип об'єкта"
    rows:
      - fields:
          - name: "action_type"
            type: "select"
            required: true
            label: "Дія"
            placeholder: "Оберіть..."
            options:
              - value: "sell"
                label: "Продаю"
              - value: "rent"
                label: "Здаю в оренду"
          - name: "property_type"
            type: "select"
            required: true
            label: "Вид нерухомості"
            placeholder: "Оберіть..."
            options:
              - value: "apartment"
                label: "Квартира"
              - value: "house"
                label: "Будинок"
              - value: "land"
                label: "Земля"

  - id: "details"
    title: "Деталі"
    rows:
      - fields:
          - name: "surface"
            type: "number"
            required: true
            label: "Площа (м²)"
            min: 1
            col: "col-12 col-md-6"
            depends:
              - field: "property_type"
                except: ["land"]

      - name: "rooms"
        type: "number"
        required: true
        label: "Кімнат"
        min: 1
        max: 20
        col: "col-12 col-md-6"
        depends:
          - field: "property_type"
            except: ["land"]

submit:
  action: "/api/property"
  method: "POST"
```

---

## Schema Validation

Always validate before committing:

```sh
# Strict mode (fails on unknown keys)
node tools/validate-config.mjs _data/my-form.yml --strict

# Non-strict (allows unknown keys, useful for exploration)
node tools/validate-config.mjs _data/my-form.yml

# Validate every *.yml in a data directory (no per-form name list)
node tools/validate-configs.mjs _data --strict
```

The `--strict` flag ensures your config uses only keys the renderer understands. Unknown keys are reported but don't break the build in non-strict mode.

The directory form uses the same parser, schema and strict rules as the single-file tool, so a newly added YAML config is gated without editing any script or test. It prints the file name for every result and exits 1 on the first file with schema errors — or, under `--strict`, with keys outside the schema. Use it as the site-wide data gate instead of maintaining a list of config names.