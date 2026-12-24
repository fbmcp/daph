// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { MlAnomalyPointResult, MlForecastStep } from '../../data/models/ml';

export interface MlTimelineAnomalyChip {
  ts: string;
  label: string;
  detail: string;
  direction: 'high' | 'low';
}

const COMPACT = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/**
 * Domain-agnostic compact bar under a time chart showing:
 *  - seasonality-aware anomaly points (Primitive 1), clickable to zoom into that bucket
 *  - short-horizon forecast summary with p10–p90 range (Primitive 5)
 */
@Component({
  selector: 'app-ml-timeline-insights',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (anomalyChips().length || forecastSummary()) {
      <div class="ml-strip" aria-label="ML timeline insights">
        @if (anomalyChips().length) {
          <div class="ml-group">
            <span class="ml-label">Seasonal anomalies</span>
            <div class="ml-chips">
              @for (a of anomalyChips(); track a.ts) {
                <button
                  type="button"
                  class="ml-chip mono"
                  [attr.data-dir]="a.direction"
                  [title]="a.detail"
                  (click)="anomalyPick.emit(a.ts)"
                >
                  {{ a.label }}
                </button>
              }
            </div>
          </div>
        }
        @if (forecastSummary(); as fc) {
          <div class="ml-group ml-forecast">
            <span class="ml-label">{{ fc.title }}</span>
            <span class="ml-fc-val mono">{{ fc.value }}</span>
            <span class="muted ml-fc-range mono">{{ fc.range }}</span>
          </div>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .ml-strip {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
      margin-top: var(--sp-3);
      padding: var(--sp-3) var(--sp-4);
      border: 1px solid var(--border);
      border-radius: var(--r-md, 10px);
      background: var(--surface, var(--bg));
    }
    .ml-group {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-2);
    }
    .ml-label {
      font-size: var(--fs-xs);
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--fg-2);
    }
    .ml-chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-1);
    }
    .ml-chip {
      font-size: var(--fs-xs);
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--border);
      background: transparent;
      color: inherit;
      cursor: pointer;
    }
    .ml-chip[data-dir='high'] {
      color: var(--danger);
      border-color: color-mix(in srgb, var(--danger) 45%, transparent);
    }
    .ml-chip[data-dir='low'] {
      color: var(--warn);
      border-color: color-mix(in srgb, var(--warn) 45%, transparent);
    }
    .ml-chip:hover {
      background: color-mix(in srgb, var(--fg-3) 10%, transparent);
    }
    .ml-fc-val {
      font-size: var(--fs-sm);
      font-weight: 600;
    }
    .ml-fc-range {
      font-size: var(--fs-xs);
    }
  `,
})
export class MlTimelineInsights {
  readonly anomalies = input<readonly MlAnomalyPointResult[]>([]);
  readonly forecast = input<readonly MlForecastStep[]>([]);
  readonly maxAnomalies = input<number>(5);
  readonly anomalyPick = output<string>();

  protected readonly anomalyChips = computed<MlTimelineAnomalyChip[]>(() =>
    this.anomalies()
      .filter((p) => p.is_anomaly && p.direction !== 'normal')
      .slice(-this.maxAnomalies())
      .map((p) => {
        const day = p.ts.slice(0, 10);
        const arrow = p.direction === 'high' ? '↑' : '↓';
        const val = p.value !== null ? COMPACT.format(Math.round(p.value)) : '?';
        const exp = p.expected !== null ? COMPACT.format(Math.round(p.expected)) : '?';
        return {
          ts: p.ts,
          direction: p.direction === 'high' ? 'high' : 'low',
          label: `${day} ${arrow} ${val}`,
          detail: `Observed ${val} vs. expected ${exp} (score ${p.score.toFixed(1)})`,
        };
      }),
  );

  protected readonly forecastSummary = computed(() => {
    const steps = this.forecast();
    if (!steps.length) return null;
    const sumP50 = steps.reduce((acc, s) => acc + s.p50, 0);
    const sumP10 = steps.reduce((acc, s) => acc + s.p10, 0);
    const sumP90 = steps.reduce((acc, s) => acc + s.p90, 0);
    const first = steps[0]!.ts.slice(0, 10);
    const last = steps[steps.length - 1]!.ts.slice(0, 10);
    const span = first === last ? first : `${first} – ${last}`;
    return {
      title: `Forecast (${span})`,
      value: `${COMPACT.format(Math.round(sumP50))} events`,
      range: `(p10–p90: ${COMPACT.format(Math.round(sumP10))}–${COMPACT.format(Math.round(sumP90))})`,
    };
  });
}
