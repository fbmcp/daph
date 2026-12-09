// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getWorkflow, storeWorkflowConfig } from '../api/generated/functions';
import type { JsonObject, TileSpec } from '../api/generated/models';
import { DataService } from './data';

/** The most views a workflow may have (fbmcp-c's `WorkflowViews.Max`). */
export const MAX_VIEWS = 20;

/** Views live in `dataset.views`, which fbmcp-c checks from schemaVersion 4 on. */
export const VIEWS_SCHEMA_VERSION = 4;

const STATUS_KINDS: readonly string[] = ['attention', 'runs', 'agents', 'note', 'workflows'];

/**
 * A tile spec as a view of `workflow`: without its workflow and range, since a view belongs to its workflow and
 * follows the portal's range. A string says why it cannot be one.
 */
export function asView(spec: TileSpec, workflow: string): TileSpec | string {
  if (STATUS_KINDS.includes(spec.kind)) return 'Only charts of one workflow’s data can be views.';
  if (spec.workflows?.length) return 'This tile shows several workflows; a view belongs to one.';
  if (spec.dimensionWorkflow || spec.dimension2Workflow)
    return 'This tile groups by another workflow’s field; a view belongs to one workflow.';
  if (spec.workflow && spec.workflow !== workflow) return `This tile shows ${spec.workflow}.`;
  const view: TileSpec = { ...spec };
  for (const k of ['workflow', 'workflows', 'range', 'from', 'to', 'terminal', 'compare'] as const)
    delete view[k];
  // Unset fields are left out: fbmcp-c refuses a field a kind does not take, even when null.
  for (const [k, v] of Object.entries(view))
    if (v === null || v === undefined) delete (view as unknown as Record<string, unknown>)[k];
  return view;
}

/** The view as a tile of its workflow, reading `range` (Explore's) when given; else every row (measures) or 7 days. */
export function viewTile(
  view: TileSpec,
  workflow: string,
  range: { from: number; to: number } | null,
): TileSpec {
  const spec: TileSpec = { ...view, workflow };
  if (range) {
    spec.from = new Date(range.from * 1000).toISOString();
    spec.to = new Date(range.to * 1000).toISOString();
  }
  return spec;
}

/** A change to a workflow's views; a string refuses it with a reason. */
export type ViewsEdit = (views: TileSpec[]) => TileSpec[] | string;

export const addView =
  (view: TileSpec): ViewsEdit =>
  (views) =>
    views.length >= MAX_VIEWS
      ? `This workflow already has ${MAX_VIEWS} views; remove one first.`
      : [...views, view];

export const removeView =
  (index: number): ViewsEdit =>
  (views) =>
    views.filter((_, i) => i !== index);

export const renameView =
  (index: number, title: string): ViewsEdit =>
  (views) => {
    const t = title.trim();
    if (!t || t.length > 80) return 'A title is 1-80 characters.';
    return views.map((v, i) => (i === index ? { ...v, title: t } : v));
  };

export const moveView =
  (index: number, by: -1 | 1): ViewsEdit =>
  (views) => {
    const to = index + by;
    if (to < 0 || to >= views.length) return views;
    const next = [...views];
    [next[index], next[to]] = [next[to], next[index]];
    return next;
  };

/** The config with its views changed, or why not. Pure, so the rules are tested without fbmcp-c. */
export function editViews(stored: JsonObject, edit: ViewsEdit): JsonObject | string {
  const config = stored as unknown as Record<string, unknown>;
  const version = Number(config['schemaVersion'] ?? 1);
  if (!(version >= VIEWS_SCHEMA_VERSION))
    return `This workflow's config is schemaVersion ${version}; views need ${VIEWS_SCHEMA_VERSION}. Raise it in the config first.`;
  const dataset = (config['dataset'] ?? {}) as Record<string, unknown>;
  if (typeof dataset !== 'object' || dataset === null || Array.isArray(dataset))
    return 'This workflow has no dataset section.';
  const before = Array.isArray(dataset['views']) ? (dataset['views'] as TileSpec[]) : [];
  const after = edit(before);
  if (typeof after === 'string') return after;
  const nextDataset: Record<string, unknown> = { ...dataset };
  if (after.length) nextDataset['views'] = after;
  else delete nextDataset['views'];
  return { ...config, dataset: nextDataset } as unknown as JsonObject;
}

/** fbmcp-c's answer to a refused config, as one line. */
function refusal(e: unknown): string {
  if (!(e instanceof HttpErrorResponse)) return 'The workflow could not be saved.';
  if (e.status === 403) return 'Saving views needs the operator role.';
  if (e.status === 404) return 'There is no such workflow.';
  if (e.status === 400) {
    const p = e.error as { errors?: Record<string, string[]>; detail?: string } | null;
    const lines = p?.errors ? Object.values(p.errors).flat() : [p?.detail ?? 'invalid'];
    return 'fbmcp-c refused the view: ' + lines.join('; ');
  }
  return 'The workflow could not be saved.';
}

/**
 * Changes a workflow's views: reads the latest config, applies the change, and stores it as a new revision with
 * If-Match, so someone else's newer save is never overwritten. When it changed in between, it reads it again and
 * tries once more (docs/features/graphs.md).
 */
@Injectable({ providedIn: 'root' })
export class WorkflowViews {
  private readonly api = inject(Api);
  private readonly data = inject(DataService);

  /** Resolves with the new revision; rejects with an Error whose message the user can read. */
  async change(workflowId: string, edit: ViewsEdit): Promise<number> {
    for (let attempt = 0; ; attempt++) {
      let rev;
      try {
        rev = await this.api.invoke(getWorkflow, { workflowId });
      } catch (e) {
        throw new Error(refusal(e));
      }
      const next = editViews(rev.config, edit);
      if (typeof next === 'string') throw new Error(next);
      try {
        const saved = await this.api.invoke(storeWorkflowConfig, {
          workflowId,
          'If-Match': rev.eTag,
          body: { config: next },
        });
        // The workflow list carries the dataset, and so the views: read it again.
        this.data.invalidate();
        return Number(saved.revision);
      } catch (e) {
        if (e instanceof HttpErrorResponse && e.status === 412 && attempt === 0) continue;
        if (e instanceof HttpErrorResponse && e.status === 412)
          throw new Error('The workflow kept changing while saving. Try again.');
        throw new Error(refusal(e));
      }
    }
  }
}
