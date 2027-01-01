// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The pure half of the workflow config form: reading fbmcp-w's JSON schema
// (fetched by `npm run schema`) and editing a config object by path.

/** The part of JSON Schema the workflow schema uses. */
export interface Schema {
  type?: string | string[];
  enum?: unknown[];
  properties?: Record<string, Schema>;
  items?: Schema;
  description?: string;
  $ref?: string;
  additionalProperties?: unknown;
}

/** How a schema node is edited. `json`: no better field than JSON text (free-form maps, lists of anything). */
export type FieldKind =
  'string' | 'integer' | 'number' | 'boolean' | 'enum' | 'object' | 'strings' | 'objects' | 'json';

export type Path = readonly (string | number)[];

/** Follows `$ref`s (JSON pointers into the same schema). A node's own description wins over the target's. */
export function resolve(root: Schema, node: Schema): Schema {
  let cur = node;
  let description = node.description;
  for (let hops = 0; cur.$ref && hops < 10; hops++) {
    const target = pointer(root, cur.$ref);
    if (!target) break;
    cur = target;
    description ??= target.description;
  }
  return description === cur.description ? cur : { ...cur, description };
}

function pointer(root: Schema, ref: string): Schema | undefined {
  if (!ref.startsWith('#/')) return undefined;
  let cur: unknown = root;
  for (const part of ref.slice(2).split('/')) {
    if (cur === null || typeof cur !== 'object') return undefined;
    // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop.prototype-pollution-loop -- it only reads
    cur = (cur as Record<string, unknown>)[part.replace(/~1/g, '/').replace(/~0/g, '~')];
  }
  return cur as Schema | undefined;
}

/** The types of a node without "null": a nullable string is a string here (an empty field is left out). */
function typesOf(node: Schema): string[] {
  return (Array.isArray(node.type) ? node.type : node.type ? [node.type] : []).filter(
    (t) => t !== 'null',
  );
}

export function fieldKind(node: Schema): FieldKind {
  if (node.enum) return 'enum';
  const types = typesOf(node);
  if (types.length !== 1) return 'json';
  switch (types[0]) {
    case 'string':
    case 'integer':
    case 'number':
    case 'boolean':
      return types[0];
    case 'object':
      return node.properties ? 'object' : 'json';
    case 'array':
      if (
        node.items?.type === 'string' ||
        (node.items?.type as string[] | undefined)?.[0] === 'string'
      )
        return 'strings';
      return node.items ? 'objects' : 'json';
    default:
      return 'json';
  }
}

/** The value at `path`, or undefined where the path leaves the object. */
export function getAt(value: unknown, path: Path): unknown {
  let cur = value;
  for (const key of path) {
    if (cur === null || typeof cur !== 'object') return undefined;
    // nosemgrep: javascript.lang.security.audit.prototype-pollution.prototype-pollution-loop.prototype-pollution-loop -- it only reads
    cur = (cur as Record<string | number, unknown>)[key];
  }
  return cur;
}

/**
 * A copy of `root` with `value` at `path`; `undefined` removes the key (or list item), and objects left empty by
 * that go too. Objects and lists on the way are created when missing. Nothing in `root` is changed.
 */
export function setAt(root: unknown, path: Path, value: unknown): unknown {
  if (path.length === 0) return value;
  const [key, ...rest] = path;
  if (typeof key === 'number') {
    const list = Array.isArray(root) ? [...root] : [];
    const child = setAt(list[key], rest, value);
    if (child === undefined) list.splice(key, 1);
    else list[key] = child;
    return list;
  }
  const obj = isObject(root) ? { ...root } : {};
  const child = setAt(obj[key], rest, value);
  if (child === undefined || (isObject(child) && Object.keys(child).length === 0)) delete obj[key];
  else obj[key] = child;
  return obj;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return v !== null && typeof v === 'object' && !Array.isArray(v);
}

/** Lines of text as a list: trimmed, empty lines dropped. Nothing left: undefined (the key goes). */
export function linesToList(text: string): string[] | undefined {
  const list = text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  return list.length ? list : undefined;
}

/** JSON text as a value; undefined with an error when it does not parse. Empty text: no value, no error. */
export function parseJsonField(text: string): { value?: unknown; error?: string } {
  if (!text.trim()) return {};
  try {
    return { value: JSON.parse(text) };
  } catch (e) {
    return { error: (e as Error).message.replace(/^JSON\.parse: /, '') };
  }
}
