// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { PercentPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TopologyGraphView } from '../ui/widgets/topology-graph';
import { TopologyPageBloc } from './topology-page.bloc';

/** Monitoring workspace Topology & Causal RCA sector (`/w/:workspace/topology`). */
@Component({
  selector: 'app-topology-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TopologyPageBloc],
  imports: [RouterLink, PercentPipe, TopologyGraphView],
  template: `
    <section class="topo-page">
      <header class="head">
        <div>
          <span class="eyebrow">Dependency graph &amp; causal triage</span>
          <h2>Topology &amp; Root Cause</h2>
        </div>
        <button type="button" class="btn small" (click)="bloc.add({ type: 'refreshed' })">
          Refresh
        </button>
      </header>

      @if (bloc.rca(); as rca) {
        <div class="panel rca-card" [class.hot]="!!rca.primarySuspect">
          <div class="rca-head">
            <div>
              <span class="eyebrow">Causal root cause analysis</span>
              @if (rca.primarySuspect; as sup) {
                <h3>
                  Primary suspect: <span class="mono">{{ sup.node }}</span>
                  <span class="pill">{{ sup.confidence | percent: '1.0-0' }} confidence</span>
                </h3>
              } @else {
                <h3>All dependencies healthy</h3>
              }
              <p class="muted">{{ rca.summary }}</p>
            </div>
            @if (rca.primarySuspect) {
              <div class="rca-actions">
                @if (bloc.aiEnabled()) {
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="bloc.add({ type: 'draftAiRcaPressed' })"
                  >
                    ✦ Draft AI RCA
                  </button>
                }
                @if (bloc.canEdit()) {
                  <button
                    type="button"
                    class="btn small"
                    (click)="bloc.add({ type: 'openRcaIncidentPressed' })"
                  >
                    + Open root-cause incident
                  </button>
                }
              </div>
            }
          </div>
          @if (rca.blastRadius.length) {
            <div class="rca-meta mono">
              <strong>Blast radius:</strong> {{ rca.blastRadius.join(' → ') }}
            </div>
          }
          @if (rca.recentChanges.length) {
            <div class="rca-meta">
              <strong>Recent changes:</strong>
              @for (c of rca.recentChanges.slice(0, 3); track c.id) {
                <span class="pill">{{ c.kind }}: {{ c.title }}</span>
              }
            </div>
          }
        </div>
      }

      <app-topology-graph
        [nodes]="bloc.graph().nodes"
        [edges]="bloc.graph().edges"
        [selectedNodeId]="bloc.state().selectedNode?.id ?? null"
        [blastRadius]="bloc.rca()?.blastRadius ?? []"
        (nodePicked)="bloc.add({ type: 'nodePicked', node: $event })"
      />

      @if (bloc.state().selectedNode; as sel) {
        <div class="panel card">
          <div class="sel-head">
            <div>
              <span class="eyebrow">{{ sel.kind }}</span>
              <h3 class="mono">{{ sel.id }}</h3>
              <p class="muted mono">
                Health: {{ sel.health }} · Firing alerts: {{ sel.firingAlerts }} · Error rate:
                {{ sel.errorRate | percent: '1.0-1' }} · p95: {{ sel.p95Ms }}ms
              </p>
            </div>
            <div class="rca-actions">
              <a
                class="btn ghost small"
                [routerLink]="['/w', workspace()]"
                [queryParams]="{ entity: sel.id }"
              >
                Analytics →
              </a>
              <a
                class="btn ghost small"
                [routerLink]="['/w', workspace(), 'traces']"
              >
                Traces →
              </a>
            </div>
          </div>
        </div>
      }

      @if (bloc.state().error; as err) {
        <div class="error-box">{{ err }}</div>
      }

      @if (bloc.canEdit()) {
        <div class="panel card">
          <h3>Declare manual dependency</h3>
          <form
            class="form-row"
            (submit)="
              $event.preventDefault();
              addEdge(src.value, srcKind.value, dst.value, dstKind.value, rel.value);
              src.value = '';
              dst.value = ''
            "
          >
            <input #src class="input mono" type="text" placeholder="Caller (e.g. terminal-04)" required />
            <select #srcKind class="input" aria-label="Caller kind">
              <option value="service">service</option>
              <option value="terminal">terminal</option>
              <option value="host">host</option>
            </select>
            <select #rel class="input" aria-label="Relation">
              <option value="calls">calls</option>
              <option value="depends_on">depends_on</option>
              <option value="hosted_on">hosted_on</option>
            </select>
            <input #dst class="input mono" type="text" placeholder="Dependency (e.g. core-db)" required />
            <select #dstKind class="input" aria-label="Dependency kind">
              <option value="service">service</option>
              <option value="database">database</option>
              <option value="queue">queue</option>
              <option value="host">host</option>
            </select>
            <button type="submit" class="btn primary small" [disabled]="bloc.state().saving">
              Add edge
            </button>
          </form>
        </div>
      }
    </section>
  `,
  styles: `
    .topo-page {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .head,
    .rca-head,
    .sel-head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .rca-card,
    .card {
      padding: var(--sp-4);
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .rca-card.hot {
      border-color: var(--danger);
    }
    .rca-actions,
    .form-row {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
      align-items: center;
    }
    .rca-meta {
      font-size: var(--fs-xs);
    }
    .pill {
      display: inline-block;
      margin-left: 6px;
      padding: 2px 8px;
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      border: 1px solid var(--line);
    }
  `,
})
export class TopologyPage implements OnChanges {
  protected readonly bloc = inject(TopologyPageBloc);
  readonly workspace = input.required<string>();

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workspace: this.workspace() });
  }

  protected addEdge(
    sourceNode: string,
    sourceKind: string,
    targetNode: string,
    targetKind: string,
    relation: string,
  ): void {
    if (!sourceNode.trim() || !targetNode.trim()) return;
    this.bloc.add({
      type: 'edgeAdded',
      sourceNode: sourceNode.trim(),
      sourceKind,
      targetNode: targetNode.trim(),
      targetKind,
      relation,
    });
  }
}
