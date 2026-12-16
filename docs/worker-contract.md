# Worker contract

This document defines the generic contract between Form Engine and a form-processing worker.

## Request payload

The browser sends the form identity as `form`.

### Multipart (`submit.encoding: multipart` or file fields)

`FormData` fields:

- `form`: `<config.id>` (string)
- `data`: JSON string with collected field values
- `cf-turnstile-response` (or configured captcha token field): captcha token
- `images`: zero or more uploaded files

### JSON (`submit.encoding: json`)

JSON body includes:

- `form`: `<config.id>` (string)
- collected form fields
- configured captcha token field (default `cf-turnstile-response`)

The engine adds `form` from `config.id`. Existing workers that ignore unknown fields remain backward-compatible.

## Manifest

The worker should read a public manifest generated from the same form config:

- per-form: `/assets/data/forms/<id>.json`
- legacy alias (add-property only): `/assets/data/form-config.json`

Manifest shape:

```json
{
  "id": "add-property",
  "fields": [],
  "location": { "widget": "location_widget", "fields": ["region", "locality"] },
  "locationWidget": {},
  "captcha": {},
  "settings": {},
  "submit": { "sendEmail": true }
}
```

Notes:

- `fields` is the flattened field list excluding `type: "widgets"`.
- `submit.sendEmail` defaults to `true` when omitted in config.
- `captcha.action` may be provided by config/manifest for Turnstile validation.

## Form identity and demo mode

`form` in payload and the manifest `id` identify the form contract. Demo mode is represented by manifest/config flag (`submit.sendEmail: false`), not by a URL parameter. The contract does not use `?form=demo`.

## Errors

Workers may return structured error codes. The engine has built-in copy for common codes and can be extended via `submit.errors`.

Recommended code for unknown/missing manifest contract:

- `E_FORM_UNKNOWN` — submitted `form` id has no known manifest/contract.

Other existing codes include captcha/rate-limit/attachment errors (see `runtime/submit.js`).