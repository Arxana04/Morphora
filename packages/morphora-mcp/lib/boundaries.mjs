import fs from 'node:fs';
import path from 'node:path';
import { pictureType } from './live-job.mjs';

// The schema vocabulary used by this dependency-free server.
export function validate(schema, value, field = 'arguments') {
  const invalid = () => { throw Error('Invalid tool input at ' + field); };
  const type = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
  const types = [schema.type].flat();
  if (!types.includes(type) && !(types.includes('integer') && Number.isInteger(value))) invalid();
  if (schema.enum && !schema.enum.includes(value)) invalid();
  if (type === 'number' && (!Number.isFinite(value) || value < schema.minimum || value > schema.maximum)) invalid();
  if (type === 'string') {
    const length = Array.from(value).length;
    if (length < schema.minLength || length > schema.maxLength || value.includes('\0') ||
        (schema.pattern && !new RegExp(schema.pattern).test(value))) invalid();
  }
  if (type === 'array') {
    if (value.length < schema.minItems || value.length > schema.maxItems) invalid();
    value.forEach((item, i) => validate(schema.items, item, field + '[' + i + ']'));
  }
  if (type === 'object') {
    for (const key of schema.required ?? []) if (!Object.hasOwn(value, key)) invalid();
    for (const [key, item] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) invalid();
      const known = Object.hasOwn(schema.properties ?? {}, key);
      const child = known ? schema.properties[key] : schema.additionalProperties;
      if (!child) invalid();
      validate(child, item, known ? field + '.' + key : field);
    }
  }
}

// Only the operator can set the root. Reject links below it, including intermediate directories.
export function workspaceFile(root, file) {
  if (!path.isAbsolute(root) || !path.isAbsolute(file) || file.split(path.sep).includes('..')) throw Error('Invalid workspace path.');
  if (path.resolve(root) === path.parse(root).root) throw Error('Configure a dedicated workspace directory.');
  const relative = path.relative(root, file);
  if (!relative || relative.startsWith('..' + path.sep) || relative === '..' || path.isAbsolute(relative)) throw Error('Outside workspace.');
  let current = fs.realpathSync(root);
  const parts = relative.split(path.sep);
  for (const part of parts.slice(0, -1)) {
    current = path.join(current, part);
    if (!fs.lstatSync(current, { throwIfNoEntry: false })?.isDirectory()) throw Error('Folder does not exist or is a link.');
  }
  const target = path.join(current, parts.at(-1));
  const stat = fs.lstatSync(target, { throwIfNoEntry: false });
  if (stat && (!stat.isFile() || stat.nlink !== 1)) throw Error('Expected a regular unlinked file.');
  return target;
}

export function decodeImage(url, limit = 15 * 1024 * 1024) {
  const invalid = Error('Invalid or oversized studio image.');
  if (typeof url !== 'string' || url.length > 4 * Math.ceil(limit / 3) + 32) throw invalid;
  const [, mimeType, data] = /^data:(image\/(?:png|jpeg|webp));base64,([a-zA-Z0-9+/]+={0,2})$/.exec(url) ?? [];
  if (!data) throw invalid;
  const bytes = Buffer.from(data, 'base64');
  if (bytes.length > limit || bytes.toString('base64') !== data || pictureType(bytes) !== mimeType) throw invalid;
  return { mimeType, data, bytes };
}
