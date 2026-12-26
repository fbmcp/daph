// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import type { TraceSpan } from '../../data/models/traces';

interface SpanRow {
  span: TraceSpan;
  depth: number;
  leftPct: number;
  widthPct: number;
  critical: boolean;
}

/**
 * Pure presentational distributed trace waterfall (Gantt chart).
 * Displays indented parent→child spans, proportional duration bars, error badges, and critical-path highlights.
 */
@Component({
  selector: 'app-trace-waterfall',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe],
  template: `
    <div class="wf panel">
      <div class="wf-head">
        <span>Service / Operation</span>
        <span>Timeline ({{ totalDurationMs() | number: '1.0-1' }} ms)</span>
      </div>
      @for (row of rows(); track row.span.spanId) {
        <button
          type="button"
          class="wf-row"
          [class.selected]="selectedSpanId() === row.span.spanId"
          [class.err]="row.span.status === 'error'"
          (click)="spanPicked.emit(row.span)"
        >
          <div class="wf-label" [style.padding-left.px]="8 + row.depth * 16">
            <span class="svc">{{ row.span.service }}</span>
            <span class="op mono">{{ row.span.operation }}</span>
            @if (row.span.status === 'error') {
              <span class="tag err">err</span>
            }
            @if (row.critical) {
              <span class="tag crit">critical path</span>
            }
          </div>
          <div class="wf-track">
            <div
              class="wf-bar"
              [class.err]="row.span.status === 'error'"
              [class.crit]="row.critical"
              [style.left.%]="row.leftPct"
              [style.width.%]="row.widthPct"
            >
              <span class="dur mono">{{ row.span.durationMs | number: '1.0-1' }}ms</span>
            </div>
          </div>
        </button>
      }
    </div>
  `,
  styles: `
    .wf {
      overflow: hidden;
    }
    .wf-head {
      display: grid;
      grid-template-columns: minmax(220px, 38%) 1fr;
      padding: var(--sp-2) var(--sp-3);
      border-bottom: 1px solid var(--line);
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .wf-row {
      display: grid;
      grid-template-columns: minmax(220px, 38%) 1fr;
      align-items: center;
      width: 100%;
      padding: 6px var(--sp-3) 6px 0;
      border: none;
      border-bottom: 1px solid var(--line);
      background: transparent;
      color: var(--fg);
      text-align: left;
      cursor: pointer;
    }
    .wf-row:hover,
    .wf-row.selected {
      background: var(--bg-2);
    }
    .wf-label {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      overflow: hidden;
    }
    .svc {
      font-weight: 600;
      font-size: var(--fs-xs);
      white-space: nowrap;
    }
    .op {
      font-size: var(--fs-xs);
      color: var(--fg-2);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .tag {
      font-size: 10px;
      padding: 1px 6px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
      white-space: nowrap;
    }
    .tag.err {
      border-color: var(--danger);
      color: var(--danger);
    }
    .tag.crit {
      border-color: var(--accent);
      color: var(--accent);
    }
    .wf-track {
      position: relative;
      height: 18px;
      background: color-mix(in srgb, var(--line) 40%, transparent);
      border-radius: 3px;
    }
    .wf-bar {
      position: absolute;
      top: 2px;
      bottom: 2px;
      min-width: 4px;
      border-radius: 3px;
      background: var(--fg-2);
      display: flex;
      align-items: center;
    }
    .wf-bar.crit {
      background: var(--accent);
    }
    .wf-bar.err {
      background: var(--danger);
    }
    .dur {
      position: absolute;
      left: calc(100% + 6px);
      font-size: 11px;
      color: var(--fg-2);
      white-space: nowrap;
    }
  `,
})
export class TraceWaterfall {
  readonly spans = input<readonly TraceSpan[]>([]);
  readonly totalDurationMs = input(0);
  readonly criticalPath = input<readonly string[]>([]);
  readonly selectedSpanId = input<string | null>(null);
  readonly spanPicked = output<TraceSpan>();

  protected readonly rows = computed<SpanRow[]>(() => {
    const list = this.spans();
    if (!list.length) return [];
    const crit = new Set(this.criticalPath());
    const startMs = Math.min(...list.map((s) => Date.parse(s.startedAt)));
    const total = Math.max(1, this.totalDurationMs());

    const byParent = new Map<string, TraceSpan[]>();
    const ids = new Set(list.map((s) => s.spanId));
    const roots: TraceSpan[] = [];
    for (const s of list) {
      if (!s.parentSpanId || !ids.has(s.parentSpanId)) {
        roots.push(s);
      } else {
        const arr = byParent.get(s.parentSpanId) ?? [];
        arr.push(s);
        byParent.set(s.parentSpanId, arr);
      }
    }

    const out: SpanRow[] = [];
    const walk = (span: TraceSpan, depth: number) => {
      const offset = Math.max(0, Date.parse(span.startedAt) - startMs);
      const leftPct = Math.min(98, (offset / total) * 100);
      const widthPct = Math.max(1, Math.min(100 - leftPct, (span.durationMs / total) * 100));
      out.push({ span, depth, leftPct, widthPct, critical: crit.has(span.spanId) });
      for (const child of byParent.get(span.spanId) ?? []) {
        walk(child, depth + 1);
      }
    };
    for (const r of roots) walk(r, 0);
    return out;
  });
}
