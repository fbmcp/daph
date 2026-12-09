// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  resource,
} from '@angular/core';
import { DataService } from '../core/data';
import type { Dataset } from '../core/dataset';
import { fieldLabel } from '../charts/format';
import { SegPill } from '../ui/seg-pill';
import { Tip } from '../ui/tip';
import { distributionBars, measureOptions, measureText } from './measures';

const numberFormat = new Intl.NumberFormat('en-US');

/**
 * The dataset counterpart to Explore's TrendPanel: for a measurements dataset, shows the headline
 * average and the overall distribution/spread of the active measure across all rows (reusing
 * `distributionBars` from graphs/measures.ts), with a measure switch when there are several.
 */
@Component({
  selector: 'app-dataset-trend-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SegPill, Tip],
  template: `
    @if (measure(); as m) {
      <div class="explain-row">
        <p class="lead">
          @if (dist.value(); as d) {
            Average <b class="data">{{ labelOf(m) }}</b> is
            <b class="data">{{ num(d.mean) }}</b> across
            <b class="data">{{ fmt(d.n) }}</b> {{ rowLabel() }}.
          } @else if (dist.error()) {
            <span class="faint">Could not read the {{ labelOf(m) }} distribution.</span>
          } @else {
            <span class="faint">Reading {{ labelOf(m) }}…</span>
          }
        </p>
      </div>

      <section class="panel dist-panel" aria-label="Measure distribution">
        <div class="panel-head">
          @if (measures().length > 1) {
            <div class="seg" appSegPill role="group" aria-label="Measure">
              @for (opt of measures(); track opt.value) {
                <button
                  type="button"
                  [class.on]="opt.value === m"
                  (click)="pickMeasure(opt.value)"
                >
                  {{ labelOf(opt.value) }}
                </button>
              }
            </div>
          } @else {
            <h2>Distribution of {{ labelOf(m) }}</h2>
          }
          <span class="faint hint">Spread across every row in scope</span>
        </div>
        <div class="body">
          @if (dist.value(); as d) {
            @if (bars().length) {
              <div class="bars" role="img" [attr.aria-label]="'Spread of ' + labelOf(m)">
                @for (b of bars(); track $index) {
                  <span class="col" [appTip]="b.label + '\n' + fmt(b.count) + ' values'">
                    <span class="b" [style.height.%]="Math.max(b.height * 100, 2)"></span>
                  </span>
                }
              </div>
              <p class="faint q">
                {{ d.exact ? 'Exact values' : 'Values within 1%' }} · min
                <span class="data">{{ num(d.min) }}</span> · 10th
                <span class="data">{{ num(d.p10) }}</span> · 25th
                <span class="data">{{ num(d.p25) }}</span> · median
                <span class="data">{{ num(d.p50) }}</span> · 75th
                <span class="data">{{ num(d.p75) }}</span> · 90th
                <span class="data">{{ num(d.p90) }}</span> · max
                <span class="data">{{ num(d.max) }}</span>
              </p>
            } @else {
              <p class="muted empty">No numeric values in this scope.</p>
            }
          } @else if (dist.error()) {
            <div class="error-box">The distribution could not be loaded.</div>
          } @else {
            <div class="skeleton" style="height: 110px"></div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .dist-panel {
      margin-bottom: 16px;
    }
    .hint {
      font-size: 12px;
      color: var(--fg-3);
    }
    .body {
      padding: 12px 16px 14px;
    }
    .bars {
      display: flex;
      align-items: flex-end;
      gap: 2px;
      height: 110px;
      padding-top: 6px;
    }
    .bars .col {
      flex: 1;
      min-width: 3px;
      height: 100%;
      display: flex;
      align-items: flex-end;
    }
    .bars .col:hover {
      background: var(--hover);
    }
    .bars .b {
      width: 100%;
      background: var(--accent);
      border-radius: 2px 2px 0 0;
    }
    .q {
      margin: 8px 0 0;
      font-size: 12px;
    }
    .empty {
      margin: 0;
      font-size: 13px;
    }
  `,
})
export class DatasetTrendPanel {
  private readonly data = inject(DataService);
  protected readonly Math = Math;

  readonly workflow = input.required<string>();
  readonly dataset = input.required<Dataset>();
  readonly from = input<string | undefined>(undefined);
  readonly to = input<string | undefined>(undefined);
  readonly rowLabel = input('rows');
  readonly initialMeasure = input<string | undefined>(undefined);

  readonly measureChange = output<string>();

  protected readonly measures = computed(() => measureOptions(this.dataset()));
  protected readonly measure = linkedSignal(() => {
    const ms = this.measures();
    const init = this.initialMeasure();
    if (init && ms.some((o) => o.value === init)) return init;
    return ms[0]?.value ?? '';
  });

  protected readonly dist = resource({
    params: () => {
      const m = this.measure();
      return m
        ? {
            Workflow: this.workflow(),
            Dimension: '',
            Measure: m,
            From: this.from(),
            To: this.to(),
          }
        : undefined;
    },
    loader: ({ params }) => this.data.measureDistribution(params),
  });

  protected readonly bars = computed(() => distributionBars(this.dist.value()?.points ?? []));

  protected pickMeasure(m: string): void {
    this.measure.set(m);
    this.measureChange.emit(m);
  }

  protected labelOf(field: string): string {
    return fieldLabel(field, this.dataset().fieldMeta);
  }

  protected fmt(n: number | string | null | undefined): string {
    return n == null ? '—' : numberFormat.format(Number(n));
  }

  protected num(v: number | string | null | undefined): string {
    return measureText(v);
  }
}
