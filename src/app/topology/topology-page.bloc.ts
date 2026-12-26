// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { AskPanel } from '../ai/ask-panel';
import { AssistService } from '../ai/assist';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { TracesRepository } from '../data/traces.repository';
import { IncidentCreator } from '../incidents/incident-creator';
import type { RootCauseAnalysis, TopologyGraph, TopologyNode } from '../data/models/traces';

export interface TopologyPageState {
  workspace: string;
  selectedNode: TopologyNode | null;
  saving: boolean;
  error: string | null;
}

export type TopologyPageEvent =
  | { type: 'opened'; workspace: string }
  | { type: 'nodePicked'; node: TopologyNode }
  | {
      type: 'edgeAdded';
      sourceNode: string;
      sourceKind: string;
      targetNode: string;
      targetKind: string;
      relation: string;
    }
  | { type: 'edgeDeleted'; id: string }
  | { type: 'draftAiRcaPressed' }
  | { type: 'openRcaIncidentPressed' }
  | { type: 'refreshed' }
  | { type: 'patched'; patch: Partial<TopologyPageState> };

@Injectable()
export class TopologyPageBloc extends Bloc<TopologyPageEvent, TopologyPageState> {
  private readonly repo = inject(TracesRepository);
  private readonly me = inject(Me, { optional: true });
  private readonly assist = inject(AssistService, { optional: true });
  private readonly askPanel = inject(AskPanel, { optional: true });
  private readonly incidentCreator = inject(IncidentCreator, { optional: true });
  private readonly rev = signal(0);

  readonly canEdit = computed(() => this.me?.canChangeWorkflows() ?? false);
  readonly aiEnabled = computed(() => this.assist?.available() ?? false);

  private readonly graphRes = resource({
    params: () => {
      const ws = this.state().workspace;
      return ws ? { v: this.rev(), workspace: ws } : undefined;
    },
    loader: ({ params }) =>
      this.repo
        .topology(params.workspace, true)
        .catch(() => ({ workspace: params.workspace, nodes: [], edges: [] })),
  });

  private readonly rcaRes = resource({
    params: () => {
      const s = this.state();
      return s.workspace
        ? { v: this.rev(), workspace: s.workspace, focusNode: s.selectedNode?.id }
        : undefined;
    },
    loader: ({ params }) =>
      this.repo.rca(params.workspace, params.focusNode).catch(() => null),
  });

  readonly graph = computed<TopologyGraph>(
    () => this.graphRes.value() ?? { workspace: this.state().workspace, nodes: [], edges: [] },
  );
  readonly rca = computed<RootCauseAnalysis | null>(() => this.rcaRes.value() ?? null);
  readonly loading = computed(() => this.graphRes.isLoading());

  constructor() {
    super({ workspace: '', selectedNode: null, saving: false, error: null });
  }

  protected reduce(state: TopologyPageState, event: TopologyPageEvent): TopologyPageState {
    switch (event.type) {
      case 'opened':
        return state.workspace === event.workspace
          ? state
          : { workspace: event.workspace, selectedNode: null, saving: false, error: null };
      case 'nodePicked':
        return {
          ...state,
          selectedNode: state.selectedNode?.id === event.node.id ? null : event.node,
        };
      case 'patched':
        return { ...state, ...event.patch };
      default:
        return state;
    }
  }

  protected override handle(event: TopologyPageEvent): void {
    switch (event.type) {
      case 'refreshed':
        this.rev.update((v) => v + 1);
        break;
      case 'edgeAdded':
        void this.run(() =>
          this.repo.upsertEdge(
            this.state().workspace,
            event.sourceNode,
            event.sourceKind,
            event.targetNode,
            event.targetKind,
            event.relation,
          ),
        );
        break;
      case 'edgeDeleted':
        void this.run(() => this.repo.deleteEdge(event.id));
        break;
      case 'draftAiRcaPressed': {
        const r = this.rca();
        if (!r || !this.askPanel) break;
        const prompt =
          `Draft a concise Root Cause Analysis brief for workspace "${r.workspace}". ` +
          `Causal summary: ${r.summary}` +
          (r.blastRadius.length ? ` Blast radius: ${r.blastRadius.join(', ')}.` : '') +
          (r.recentChanges.length
            ? ` Recent changes: ${r.recentChanges.map((c) => `${c.kind}: ${c.title}`).join('; ')}.`
            : '');
        void this.askPanel.ask(prompt);
        break;
      }
      case 'openRcaIncidentPressed': {
        const r = this.rca();
        if (!r?.primarySuspect || !this.incidentCreator) break;
        this.incidentCreator.open({
          workspaceSlug: r.workspace,
          title: `Root cause suspect: ${r.primarySuspect.node}`,
          description: r.summary,
          severity: r.primarySuspect.confidence >= 0.7 ? 'critical' : 'high',
          evidence: [
            {
              kind: 'attention_signal',
              entity: r.primarySuspect.node,
              summary: r.summary,
            },
          ],
        });
        break;
      }
    }
  }

  private async run(fn: () => Promise<unknown>): Promise<void> {
    this.add({ type: 'patched', patch: { saving: true, error: null } });
    try {
      await fn();
      this.rev.update((v) => v + 1);
      this.add({ type: 'patched', patch: { saving: false } });
    } catch {
      this.add({
        type: 'patched',
        patch: { saving: false, error: 'Could not update topology dependency.' },
      });
    }
  }
}
