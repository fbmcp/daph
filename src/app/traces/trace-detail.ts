// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { DatePipe, DecimalPipe, JsonPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { TraceWaterfall } from '../ui/widgets/trace-waterfall';
import { TraceDetailBloc } from './trace-detail.bloc';

/** Trace detail page with Span Waterfall Gantt and Logs↔Traces correlation (`/w/:workspace/traces/:traceId`). */
@Component({
  selector: 'app-trace-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TraceDetailBloc],
  imports: [RouterLink, DatePipe, DecimalPipe, JsonPipe, TraceWaterfall],
  template: `
    <section class="trace-detail">
      <a class="back" [routerLink]="['/w', workspace(), 'traces']">← All traces</a>

      @if (bloc.loading() && !bloc.detail()) {
        <div class="skeleton" style="height: 220px"></div>
      } @else if (bloc.detail(); as d) {
        <header class="head">
          <div>
            <span class="eyebrow mono">Trace {{ d.traceId }}</span>
            <h2>
              {{ d.spans[0]?.service }} · {{ d.spans[0]?.operation }}
            </h2>
            <p class="muted mono">
              {{ d.spans.length }} spans · {{ d.totalDurationMs | number: '1.0-1' }} ms ·
              {{ d.errorCount }} errors · {{ d.startedAt | date: 'medium' : 'UTC' }}
            </p>
          </div>
          <a
            class="btn small"
            [routerLink]="['/w', workspace()]"
            [queryParams]="{ q: d.traceId }"
          >
            View correlated logs →
          </a>
        </header>

        <app-trace-waterfall
          [spans]="d.spans"
          [totalDurationMs]="d.totalDurationMs"
          [criticalPath]="d.criticalPathSpanIds"
          [selectedSpanId]="bloc.state().selectedSpan?.spanId ?? null"
          (spanPicked)="bloc.add({ type: 'spanPicked', span: $event })"
        />

        @if (bloc.state().selectedSpan; as sp) {
          <div class="panel card">
            <h3>{{ sp.service }} · {{ sp.operation }}</h3>
            <p class="muted mono">
              Span {{ sp.spanId }} · {{ sp.kind }} · {{ sp.status }} ·
              {{ sp.durationMs | number: '1.0-1' }} ms
              @if (sp.statusMessage) {
                · {{ sp.statusMessage }}
              }
            </p>
            @if (sp.attributes) {
              <pre class="mono attrs">{{ sp.attributes | json }}</pre>
            }
          </div>
        }
      } @else {
        <div class="panel card"><p class="muted">Trace not found.</p></div>
      }
    </section>
  `,
  styles: `
    .trace-detail {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .back {
      font-size: var(--fs-sm);
      color: var(--fg-2);
      text-decoration: none;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .card {
      padding: var(--sp-4);
    }
    .attrs {
      margin: var(--sp-2) 0 0;
      font-size: var(--fs-xs);
      overflow-x: auto;
    }
  `,
})
export class TraceDetail implements OnChanges {
  protected readonly bloc = inject(TraceDetailBloc);
  readonly workspace = input.required<string>();
  readonly traceId = input.required<string>();

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', traceId: this.traceId() });
  }
}
