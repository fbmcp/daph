// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { FieldRole } from '../../core/dataset';
import {
  listSlot,
  stringSlot,
  workflowByRole,
  WorkspaceDef,
  WorkspaceWorkflow,
} from './workspace-resolver';

export interface ResolvedField {
  workflow: WorkspaceWorkflow;
  field: string;
  label: string;
}

/** Human-readable label for a field from `dataset.fieldMeta`, falling back to title-cased name. */
export function labelOfField(wf: WorkspaceWorkflow, field: string): string {
  const meta = wf.dataset.fieldMeta[field]?.label;
  if (meta) return meta;
  return field
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** True when `wf` declares `field` in `dataset.fields` and it is NOT marked `personal`. */
export function hasSafeField(
  wf: WorkspaceWorkflow | undefined,
  field: string | undefined,
  roleFilter?: FieldRole,
): boolean {
  if (!wf || !field) return false;
  const role = wf.dataset.fields[field];
  if (!role || role === 'personal') return false;
  return roleFilter ? role === roleFilter : true;
}

/**
 * Finds the first workflow in `ws` that declares `field` (non-personal).
 * Checks `preferredRole` first so split multi-workbook workspaces pick the canonical owner,
 * while single-workbook / flat workspaces resolve seamlessly on their one workflow.
 */
export function findWorkflowWithField(
  ws: WorkspaceDef,
  field: string,
  preferredRole?: string,
  roleFilter?: FieldRole,
): WorkspaceWorkflow | undefined {
  if (preferredRole) {
    const pref = workflowByRole(ws, preferredRole);
    if (hasSafeField(pref, field, roleFilter)) return pref;
  }
  return ws.workflows.find((w) => hasSafeField(w, field, roleFilter));
}

/**
 * Resolves a single semantic field across a workspace regardless of whether data was fed
 * as 1 combined workbook/CSV or multiple linked workflows:
 *   1. Explicit `dataset.dashboard.slots[slotKey]` (validated against `dataset.fields`)
 *   2. Ordered candidate names (validated against `dataset.fields`)
 *   3. Optional fallback to first non-personal field matching `roleFilter`
 */
export function resolveSemanticField(
  ws: WorkspaceDef,
  opts: {
    slotKey?: string;
    preferredRole?: string;
    candidates?: readonly string[];
    roleFilter?: FieldRole;
    exclude?: readonly string[];
    fallbackToAny?: boolean;
  },
): ResolvedField | null {
  const excluded = new Set(opts.exclude ?? []);
  const orderedWfs = orderedWorkflows(ws, opts.preferredRole);

  // 1. Explicit slot binding on any workflow (preferredRole first)
  if (opts.slotKey) {
    for (const w of orderedWfs) {
      const slotVal = stringSlot(w, opts.slotKey);
      if (slotVal && !excluded.has(slotVal)) {
        const owner = findWorkflowWithField(ws, slotVal, w.role, opts.roleFilter);
        if (owner) return { workflow: owner, field: slotVal, label: labelOfField(owner, slotVal) };
      }
    }
  }

  // 2. Candidate column names
  for (const cand of opts.candidates ?? []) {
    if (excluded.has(cand)) continue;
    const owner = findWorkflowWithField(ws, cand, opts.preferredRole, opts.roleFilter);
    if (owner) return { workflow: owner, field: cand, label: labelOfField(owner, cand) };
  }

  // 3. Fallback to first available field with the requested role
  if (opts.fallbackToAny && opts.roleFilter) {
    for (const w of orderedWfs) {
      for (const [f, r] of Object.entries(w.dataset.fields)) {
        if (r === opts.roleFilter && !excluded.has(f)) {
          return { workflow: w, field: f, label: labelOfField(w, f) };
        }
      }
    }
  }

  return null;
}

/**
 * Resolves a dynamic list of semantic fields (for facet tabs, hierarchy, survey measures, etc.):
 * combines explicit `dataset.dashboard.slots[slotKey]` array + candidates + remaining fields of `roleFilter`,
 * always filtering out missing or `personal` fields.
 */
export function resolveSemanticFieldList(
  ws: WorkspaceDef,
  opts: {
    slotKey?: string;
    preferredRole?: string;
    candidates?: readonly string[];
    roleFilter: FieldRole;
    exclude?: readonly string[];
    includeRemaining?: boolean;
    max?: number;
  },
): ResolvedField[] {
  const excluded = new Set(opts.exclude ?? []);
  const seen = new Set<string>();
  const out: ResolvedField[] = [];
  const limit = opts.max ?? 12;
  const orderedWfs = orderedWorkflows(ws, opts.preferredRole);

  const tryAdd = (field: string, preferWf?: WorkspaceWorkflow) => {
    if (out.length >= limit || excluded.has(field) || seen.has(field)) return;
    const owner =
      preferWf && hasSafeField(preferWf, field, opts.roleFilter)
        ? preferWf
        : findWorkflowWithField(ws, field, opts.preferredRole, opts.roleFilter);
    if (!owner) return;
    seen.add(field);
    out.push({ workflow: owner, field, label: labelOfField(owner, field) });
  };

  // 1. Explicit slot array
  if (opts.slotKey) {
    for (const w of orderedWfs) {
      for (const f of listSlot(w, opts.slotKey)) tryAdd(f, w);
    }
  }

  // 2. Candidate names
  for (const cand of opts.candidates ?? []) tryAdd(cand);

  // 3. Remaining schema fields of the requested role
  if (opts.includeRemaining !== false) {
    for (const w of orderedWfs) {
      for (const [f, r] of Object.entries(w.dataset.fields)) {
        if (r === opts.roleFilter) tryAdd(f, w);
      }
    }
  }

  return out;
}

/** Filters a list of metric requests to only fields that exist (non-personal) on `wf`. */
export function filterExistingMetrics<T extends { field?: string | null }>(
  wf: WorkspaceWorkflow | undefined,
  metrics: readonly T[],
): T[] {
  if (!wf) return [];
  return metrics.filter((m) => !m.field || hasSafeField(wf, m.field));
}

function orderedWorkflows(ws: WorkspaceDef, preferredRole?: string): WorkspaceWorkflow[] {
  if (!preferredRole) return ws.workflows;
  const pref = ws.workflows.filter((w) => w.role === preferredRole);
  const rest = ws.workflows.filter((w) => w.role !== preferredRole);
  return [...pref, ...rest];
}
