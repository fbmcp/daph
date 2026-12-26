// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { DrillDimFilter, DrillState } from './drill-context';

export interface ParsedPowerQuery {
  entity?: string;
  workflows: string[];
  filters: DrillDimFilter[];
  q?: string;
}

/**
 * Parses a structured Power Query string into DrillState fields:
 * - `source:term-04` or `@source:term-04` -> entity
 * - `workflow:pos-errors` -> workflows
 * - `field:val` -> eq, `field:a,b` -> in
 * - `field:>100`, `field:<50`, `field:10..50` -> range
 * - bare words / `"quoted phrases"` -> free-text `q`
 */
export function parsePowerQuery(input: string): ParsedPowerQuery {
  const tokens = tokenizeQuery(input);
  let entity: string | undefined;
  const workflows: string[] = [];
  const filters: DrillDimFilter[] = [];
  const freeText: string[] = [];

  for (const tok of tokens) {
    const colonIdx = tok.indexOf(':');
    if (colonIdx > 0 && !tok.startsWith('"')) {
      const field = tok.slice(0, colonIdx).trim();
      const rawVal = tok.slice(colonIdx + 1).trim();
      if (!rawVal) {
        freeText.push(tok);
        continue;
      }

      if (field === 'source' || field === '@source') {
        entity = unquote(rawVal);
        continue;
      }
      if (field === 'workflow') {
        const wf = unquote(rawVal);
        if (wf && !workflows.includes(wf)) workflows.push(wf);
        continue;
      }
      if (rawVal.startsWith('>')) {
        const min = Number(rawVal.slice(1));
        if (Number.isFinite(min)) {
          filters.push({ field, op: 'range', min });
          continue;
        }
      }
      if (rawVal.startsWith('<')) {
        const max = Number(rawVal.slice(1));
        if (Number.isFinite(max)) {
          filters.push({ field, op: 'range', max });
          continue;
        }
      }
      if (rawVal.includes('..')) {
        const [loStr, hiStr] = rawVal.split('..');
        const min = loStr ? Number(loStr) : undefined;
        const max = hiStr ? Number(hiStr) : undefined;
        if (
          (min !== undefined && Number.isFinite(min)) ||
          (max !== undefined && Number.isFinite(max))
        ) {
          filters.push({
            field,
            op: 'range',
            ...(min !== undefined && Number.isFinite(min) ? { min } : {}),
            ...(max !== undefined && Number.isFinite(max) ? { max } : {}),
          });
          continue;
        }
      }

      if (!rawVal.startsWith('"') && rawVal.includes(',')) {
        const values = rawVal
          .split(',')
          .map((v) => unquote(v.trim()))
          .filter(Boolean);
        if (values.length > 1) {
          filters.push({ field, op: 'in', values });
          continue;
        }
      }

      const value = unquote(rawVal);
      if (value) {
        filters.push({ field, op: 'eq', value });
        continue;
      }
    }

    freeText.push(unquote(tok));
  }

  return {
    entity,
    workflows,
    filters,
    q: freeText.length ? freeText.join(' ') : undefined,
  };
}

/** Serializes the active DrillState scope into a canonical Power Query string. */
export function serializePowerQuery(
  state: Pick<DrillState, 'entity' | 'workflows' | 'filters' | 'q'>,
): string {
  const parts: string[] = [];
  for (const wf of state.workflows) {
    parts.push(`workflow:${quoteIfNeeded(wf)}`);
  }
  if (state.entity) {
    parts.push(`source:${quoteIfNeeded(state.entity)}`);
  }
  for (const f of state.filters) {
    if (f.op === 'eq' && f.value !== undefined) {
      parts.push(`${f.field}:${quoteIfNeeded(f.value)}`);
    } else if (f.op === 'in' && f.values?.length) {
      parts.push(`${f.field}:${f.values.map(quoteIfNeeded).join(',')}`);
    } else if (f.op === 'range') {
      if (f.min !== undefined && f.max !== undefined) {
        parts.push(`${f.field}:${f.min}..${f.max}`);
      } else if (f.min !== undefined) {
        parts.push(`${f.field}:>${f.min}`);
      } else if (f.max !== undefined) {
        parts.push(`${f.field}:<${f.max}`);
      }
    }
  }
  if (state.q?.trim()) {
    parts.push(state.q.trim());
  }
  return parts.join(' ');
}

function tokenizeQuery(input: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuote = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i]!;
    if (ch === '"') {
      inQuote = !inQuote;
      cur += ch;
    } else if (!inQuote && /\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

function unquote(s: string): string {
  return s.length >= 2 && s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1) : s;
}

function quoteIfNeeded(s: string): string {
  return /\s/.test(s) ? `"${s}"` : s;
}
