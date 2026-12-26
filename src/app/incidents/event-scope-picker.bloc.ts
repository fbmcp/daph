// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import { AnalyticsRepository } from '../data/analytics.repository';
import type { IncidentEvidenceInput } from '../data/models/incidents';
import { RecordsRepository } from '../data/records.repository';
import { RulesRepository } from '../data/rules.repository';
import { RANGE_SECONDS, type DrillRange } from '../workspaces/shared/drill-context';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { buildScopeEvidence } from './incidents-model';

export type ScopePickerRange = Exclude<DrillRange, 'all'>;

export const SCOPE_PICKER_RANGES: readonly ScopePickerRange[] = ['24h', '7d', '30d', '90d'];

export interface EventScopePickerState {
  workspace: WorkspaceDef | null;
  range: ScopePickerRange;
  workflowId: string;
  entity: string;
  ruleId: string;
  text: string;
}

export type EventScopePickerEvent =
  | { type: 'synced'; workspace: WorkspaceDef }
  | { type: 'rangeChanged'; range: ScopePickerRange }
  | { type: 'workflowChanged'; workflowId: string }
  | { type: 'entityChanged'; entity: string }
  | { type: 'ruleChanged'; ruleId: string }
  | { type: 'textChanged'; text: string }
  | { type: 'reset' };

function defaultRangeFor(ws: WorkspaceDef): ScopePickerRange {
  const r = ws.defaultRange;
  if (r === '24h' || r === '7d' || r === '30d' || r === '90d') return r;
  return '24h';
}

@Injectable()
export class EventScopePickerBloc extends Bloc<EventScopePickerEvent, EventScopePickerState> {
  private readonly analytics = inject(AnalyticsRepository, { optional: true });
  private readonly records = inject(RecordsRepository, { optional: true });
  private readonly rulesRepo = inject(RulesRepository, { optional: true });
  private readonly clock = inject(DataClock);

  readonly workflowIds = computed(() => {
    const ws = this.state().workspace;
    return ws ? ws.workflows.map((w) => w.dto.id) : [];
  });

  readonly activeWorkflows = computed(() => {
    const wf = this.state().workflowId.trim();
    return wf ? [wf] : this.workflowIds();
  });

  readonly bounds = computed(() => {
    const toMs = this.clock.at() * 1000;
    const secs = RANGE_SECONDS[this.state().range] ?? RANGE_SECONDS['24h'];
    return {
      fromIso: new Date(toMs - secs * 1000).toISOString(),
      toIso: new Date(toMs).toISOString(),
    };
  });

  /** Active sources/entities in the selected time window and workflow(s), ordered by event volume. */
  readonly entities = resource({
    params: () => {
      const ws = this.state().workspace;
      if (!ws || !this.analytics) return undefined;
      const b = this.bounds();
      return {
        from: b.fromIso,
        to: b.toIso,
        workflows: this.activeWorkflows(),
      };
    },
    loader: async ({ params }) => {
      try {
        const totals = await this.analytics!.totalsOf(
          { By: 'terminal', From: params.from, To: params.to, PageSize: 200 },
          params.workflows,
        );
        const counts = new Map<string, number>();
        for (const t of totals) {
          if (!t.terminal) continue;
          counts.set(t.terminal, (counts.get(t.terminal) ?? 0) + Number(t.matched ?? 0));
        }
        return [...counts.entries()]
          .sort((a, b) => b[1] - a[1])
          .map(([name, count]) => ({ name, count }));
      } catch {
        return [] as { name: string; count: number }[];
      }
    },
  });

  /** Rules defined on the workspace's workflows (or ruleSets). */
  readonly rules = resource({
    params: () => {
      const ws = this.state().workspace;
      if (!ws || !this.rulesRepo) return undefined;
      const ids = [...ws.workflows, ...ws.ruleSets].map((w) => w.dto.id);
      return ids.length ? ids : undefined;
    },
    loader: async ({ params }) => {
      try {
        const all = await this.rulesRepo!.rules();
        const allowed = new Set(params);
        return all.filter((r) => allowed.has(r.workflow));
      } catch {
        return [];
      }
    },
  });

  /** Live count of events in `fbmcp-c` matching the currently selected scope. */
  readonly matchCount = resource({
    params: () => {
      const s = this.state();
      if (!s.workspace || !this.records) return undefined;
      const b = this.bounds();
      const wf = s.workflowId.trim() || this.workflowIds().join(',') || undefined;
      return {
        Workflow: wf,
        Terminal: s.entity.trim() || undefined,
        Rule: s.ruleId.trim() || undefined,
        From: b.fromIso,
        To: b.toIso,
        Text: s.text.trim() || undefined,
        Page: 1,
        PageSize: 1,
      };
    },
    loader: async ({ params }) => {
      try {
        const page = await this.records!.rows(params);
        return Number(page.total ?? 0);
      } catch {
        return null;
      }
    },
  });

  constructor() {
    super({
      workspace: null,
      range: '24h',
      workflowId: '',
      entity: '',
      ruleId: '',
      text: '',
    });
  }

  protected reduce(
    state: EventScopePickerState,
    event: EventScopePickerEvent,
  ): EventScopePickerState {
    switch (event.type) {
      case 'synced':
        if (state.workspace?.slug === event.workspace.slug) {
          return { ...state, workspace: event.workspace };
        }
        return {
          workspace: event.workspace,
          range: defaultRangeFor(event.workspace),
          workflowId: '',
          entity: '',
          ruleId: '',
          text: '',
        };
      case 'rangeChanged':
        return { ...state, range: event.range };
      case 'workflowChanged':
        return { ...state, workflowId: event.workflowId };
      case 'entityChanged':
        return { ...state, entity: event.entity };
      case 'ruleChanged':
        return { ...state, ruleId: event.ruleId };
      case 'textChanged':
        return { ...state, text: event.text };
      case 'reset':
        return {
          ...state,
          workflowId: '',
          entity: '',
          ruleId: '',
          text: '',
        };
      default:
        return state;
    }
  }

  /** Builds the `IncidentEvidenceInput` for the current picker selection. */
  buildEvidence(): IncidentEvidenceInput {
    const s = this.state();
    const b = this.bounds();
    return buildScopeEvidence({
      workflowId: s.workflowId || null,
      entity: s.entity || null,
      ruleId: s.ruleId || null,
      range: s.range,
      fromIso: b.fromIso,
      toIso: b.toIso,
      text: s.text || null,
      entityLabel: s.workspace?.entityLabel ?? 'Source',
      matchCount: this.matchCount.hasValue() ? this.matchCount.value() : null,
    });
  }
}
