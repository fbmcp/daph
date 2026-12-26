// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { TopologyEdge, TopologyNode } from '../../data/models/traces';

interface PositionedNode {
  node: TopologyNode;
  x: number;
  y: number;
}

interface PositionedEdge {
  edge: TopologyEdge;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  highlighted: boolean;
}

/**
 * Pure presentational zero-dependency SVG layered DAG for service/entity topology.
 * Callers appear on the left, downstream dependencies on the right, colored by live health.
 */
@Component({
  selector: 'app-topology-graph',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (!nodes().length) {
      <p class="muted empty">
        No topology nodes yet. Ingest trace spans or declare a manual dependency edge below.
      </p>
    } @else {
      <div class="graph-wrap panel">
        <svg
          [attr.viewBox]="'0 0 ' + layout().width + ' ' + layout().height"
          class="graph-svg"
          role="img"
          aria-label="Service and entity dependency topology"
        >
          <defs>
            <marker
              id="topo-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--fg-3)" />
            </marker>
          </defs>

          @for (e of layout().edges; track e.edge.id) {
            <g class="edge" [class.hi]="e.highlighted">
              <line
                [attr.x1]="e.x1"
                [attr.y1]="e.y1"
                [attr.x2]="e.x2"
                [attr.y2]="e.y2"
                marker-end="url(#topo-arrow)"
              />
              <text
                class="edge-lbl mono"
                [attr.x]="(e.x1 + e.x2) / 2"
                [attr.y]="(e.y1 + e.y2) / 2 - 6"
                text-anchor="middle"
              >
                {{ e.edge.relation }}
                @if (e.edge.p95Ms > 0) {
                  · {{ e.edge.p95Ms }}ms
                }
              </text>
            </g>
          }

          @for (n of layout().nodes; track n.node.id) {
            <g
              class="node"
              [class]="'node health-' + n.node.health"
              [class.selected]="selectedNodeId() === n.node.id"
              [class.blast]="blastSet().has(n.node.id)"
              [attr.transform]="'translate(' + n.x + ',' + n.y + ')'"
              (click)="nodePicked.emit(n.node)"
            >
              <rect x="-78" y="-26" width="156" height="52" rx="8" />
              <text class="n-kind" x="0" y="-8" text-anchor="middle">{{ n.node.kind }}</text>
              <text class="n-title mono" x="0" y="9" text-anchor="middle">{{ n.node.id }}</text>
              @if (n.node.firingAlerts > 0 || n.node.errorRate >= 0.03) {
                <text class="n-stat mono" x="0" y="22" text-anchor="middle">
                  @if (n.node.firingAlerts > 0) {
                    {{ n.node.firingAlerts }} alert{{ n.node.firingAlerts === 1 ? '' : 's' }}
                  } @else {
                    {{ (n.node.errorRate * 100).toFixed(1) }}% err
                  }
                </text>
              }
            </g>
          }
        </svg>
      </div>
    }
  `,
  styles: `
    .graph-wrap {
      overflow-x: auto;
      padding: var(--sp-3);
    }
    .graph-svg {
      width: 100%;
      min-width: 540px;
      height: auto;
      display: block;
    }
    .edge line {
      stroke: var(--line-strong);
      stroke-width: 1.5;
    }
    .edge.hi line {
      stroke: var(--accent);
      stroke-width: 2.2;
    }
    .edge-lbl {
      fill: var(--fg-3);
      font-size: 10px;
    }
    .node {
      cursor: pointer;
    }
    .node rect {
      fill: var(--bg);
      stroke: var(--line-strong);
      stroke-width: 1.5;
    }
    .node.health-warning rect {
      stroke: var(--warn);
      stroke-width: 2;
    }
    .node.health-critical rect {
      stroke: var(--danger);
      stroke-width: 2.2;
    }
    .node.selected rect {
      stroke: var(--accent);
      stroke-width: 2.5;
    }
    .node.blast rect {
      stroke-dasharray: 4 2;
    }
    .n-kind {
      fill: var(--fg-3);
      font-size: 10px;
      text-transform: uppercase;
    }
    .n-title {
      fill: var(--fg);
      font-size: 12px;
      font-weight: 600;
    }
    .n-stat {
      fill: var(--danger);
      font-size: 10px;
    }
    .empty {
      padding: var(--sp-4) 0;
      font-size: var(--fs-sm);
    }
  `,
})
export class TopologyGraphView {
  readonly nodes = input<readonly TopologyNode[]>([]);
  readonly edges = input<readonly TopologyEdge[]>([]);
  readonly selectedNodeId = input<string | null>(null);
  readonly blastRadius = input<readonly string[]>([]);
  readonly nodePicked = output<TopologyNode>();

  protected readonly blastSet = computed(() => new Set(this.blastRadius()));

  protected readonly layout = computed(() => {
    const nodes = this.nodes();
    const edges = this.edges();
    const colOf = new Map<string, number>();
    for (const n of nodes) colOf.set(n.id, 0);

    // Relax topological depth so targets sit to the right of their callers.
    for (let iter = 0; iter < nodes.length; iter++) {
      let changed = false;
      for (const e of edges) {
        const s = colOf.get(e.sourceNode) ?? 0;
        const t = colOf.get(e.targetNode) ?? 0;
        if (t <= s) {
          colOf.set(e.targetNode, Math.min(nodes.length - 1, s + 1));
          changed = true;
        }
      }
      if (!changed) break;
    }

    const columns = new Map<number, TopologyNode[]>();
    for (const n of nodes) {
      const c = colOf.get(n.id) ?? 0;
      const arr = columns.get(c) ?? [];
      arr.push(n);
      columns.set(c, arr);
    }

    const colKeys = [...columns.keys()].sort((a, b) => a - b);
    const colWidth = 230;
    const rowHeight = 88;
    const maxRows = Math.max(1, ...[...columns.values()].map((a) => a.length));
    const width = Math.max(580, colKeys.length * colWidth + 60);
    const height = Math.max(200, maxRows * rowHeight + 48);

    const posMap = new Map<string, PositionedNode>();
    const positionedNodes: PositionedNode[] = [];
    colKeys.forEach((ck, ci) => {
      const list = columns.get(ck)!;
      const x = 110 + ci * colWidth;
      const startY = (height - (list.length - 1) * rowHeight) / 2;
      list.forEach((node, ri) => {
        const pn = { node, x, y: startY + ri * rowHeight };
        posMap.set(node.id, pn);
        positionedNodes.push(pn);
      });
    });

    const sel = this.selectedNodeId();
    const positionedEdges: PositionedEdge[] = [];
    for (const edge of edges) {
      const a = posMap.get(edge.sourceNode);
      const b = posMap.get(edge.targetNode);
      if (!a || !b) continue;
      positionedEdges.push({
        edge,
        x1: a.x + 78,
        y1: a.y,
        x2: b.x - 78,
        y2: b.y,
        highlighted: !!sel && (edge.sourceNode === sel || edge.targetNode === sel),
      });
    }

    return { width, height, nodes: positionedNodes, edges: positionedEdges };
  });
}
