// Shared config-validation core for the single-file and directory CLIs.
//
// Both tools must use the exact same parser, schema and strict-mode rules. The
// single-file CLI keeps its historical output (unknown keys are warnings), while
// the directory gate turns the same findings into a failure with a file name.

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, extname } from 'node:path';
import { loadYaml } from './yaml.mjs';

export const SCHEMA_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'schema', 'form-config.schema.json');

export function loadSchema() {
  return JSON.parse(readFileSync(SCHEMA_PATH, 'utf8'));
}

// ---------------------------------------------------------------- loading

export function loadConfig(file) {
  const ext = extname(file).toLowerCase();
  if (ext === '.yml' || ext === '.yaml') return loadYaml(file);
  if (ext === '.json') return JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  throw new Error(`unsupported extension "${ext}" - pass a .yml or .json file`);
}

// ------------------------------------------------------- draft-07 subset

function resolveRef(ref, root) {
  if (!ref.startsWith('#/')) throw new Error(`only local $ref is supported, got "${ref}"`);
  return ref
    .slice(2)
    .split('/')
    .reduce((node, key) => node[key.replace(/~1/g, '/').replace(/~0/g, '~')], root);
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') return Number.isInteger(value) ? 'integer' : 'number';
  return typeof value;
}

function typeMatches(value, expected) {
  const actual = typeOf(value);
  if (expected === 'number') return actual === 'number' || actual === 'integer';
  if (expected === 'integer') return actual === 'integer';
  return actual === expected;
}

export function matches(value, schema, root) {
  const errors = [];
  check(value, schema, root, '', errors);
  return errors;
}

function check(value, schema, root, path, errors) {
  if (schema === true || schema === undefined) return;
  if (schema === false) {
    errors.push(`${path || '<root>'}: no value is allowed here`);
    return;
  }
  if (schema.$ref) {
    check(value, resolveRef(schema.$ref, root), root, path, errors);
    return;
  }

  if (schema.type !== undefined) {
    const allowed = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!allowed.some((t) => typeMatches(value, t))) {
      errors.push(`${path || '<root>'}: expected ${allowed.join('|')}, got ${typeOf(value)}`);
      return;
    }
  }

  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${path || '<root>'}: must be ${JSON.stringify(schema.const)}, got ${JSON.stringify(value)}`);
  }

  if (schema.enum && !schema.enum.some((candidate) => candidate === value)) {
    errors.push(`${path || '<root>'}: must be one of ${schema.enum.join(', ')}, got ${JSON.stringify(value)}`);
  }

  if (schema.anyOf && !schema.anyOf.some((sub) => matches(value, sub, root).length === 0)) {
    errors.push(`${path || '<root>'}: does not match any accepted shape`);
  }

  if (typeOf(value) === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path}: shorter than minLength ${schema.minLength}`);
    }
    if (schema.pattern && !new RegExp(schema.pattern, 'u').test(value)) {
      errors.push(`${path}: ${JSON.stringify(value)} does not match ${schema.pattern}`);
    }
  }

  if (typeOf(value) === 'array') {
    if (schema.minItems !== undefined && value.length < schema.minItems) {
      errors.push(`${path || '<root>'}: needs at least ${schema.minItems} item(s), got ${value.length}`);
    }
    if (schema.items) {
      value.forEach((item, i) => check(item, schema.items, root, `${path || '<root>'}[${i}]`, errors));
    }
  }

  if (typeOf(value) === 'object') {
    for (const key of schema.required || []) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        errors.push(`${path || '<root>'}: missing required key "${key}"`);
      }
    }
    const props = schema.properties || {};
    for (const [key, child] of Object.entries(value)) {
      if (props[key] !== undefined) {
        check(child, props[key], root, path ? `${path}.${key}` : key, errors);
      } else if (schema.additionalProperties === false) {
        errors.push(`${path || '<root>'}: unknown key "${key}"`);
      } else if (typeof schema.additionalProperties === 'object') {
        check(child, schema.additionalProperties, root, path ? `${path}.${key}` : key, errors);
      }
    }
  }
}

// Collects keys that exist in the data but not in the schema, for the places
// where the schema deliberately stays open.
export function collectUnknown(value, schema, root, path, out) {
  if (!schema || typeof schema !== 'object') return;
  if (schema.$ref) return collectUnknown(value, resolveRef(schema.$ref, root), root, path, out);
  if (schema.anyOf) {
    // `anyOf` next to `properties` is a constraint on this shape ("cols or
    // fields"), not an alternative shape. Only treat it as a shape choice when
    // the schema declares no properties of its own.
    if (schema.properties) return;
    const matched = schema.anyOf.filter((sub) => matches(value, sub, root).length === 0);
    if (matched.length === 1) return collectUnknown(value, matched[0], root, path, out);
    if (matched.length === 0) return;
    const props = {};
    for (const sub of matched) Object.assign(props, sub.properties || {});
    return collectUnknown(value, { properties: props, additionalProperties: true }, root, path, out);
  }
  if (typeOf(value) !== 'object' && typeOf(value) !== 'array') return;
  if (typeOf(value) === 'array') {
    if (schema.items) {
      value.forEach((item, i) => collectUnknown(item, schema.items, root, `${path || '<root>'}[${i}]`, out));
    }
    return;
  }
  const props = schema.properties || {};
  for (const [key, child] of Object.entries(value)) {
    const childPath = path ? `${path}.${key}` : key;
    if (props[key] !== undefined) {
      collectUnknown(child, props[key], root, childPath, out);
    } else if (schema.additionalProperties !== false) {
      out.push(childPath);
      if (typeof schema.additionalProperties === 'object') {
        collectUnknown(child, schema.additionalProperties, root, childPath, out);
      }
    }
  }
}
