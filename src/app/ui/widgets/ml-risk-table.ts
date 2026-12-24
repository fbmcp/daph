// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { MlEntityScoreResult, MlFeatureContribution } from '../../data/models/ml';

/**
 * Domain-agnostic table of entity risk/propensity scores with per-entity feature impact chips (Primitive 3).
 * Reusable across any vertical (terminals, bookings, properties, students, accounts).
 */
@Component({
  selector: 'app-ml-risk-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="ml-risk" [attr.aria-label]="title()">
      <header class="ml-head">
        <h3>{{ title() }}</h3>
        @if (entityLabel()) {
          <span class="muted ml-sub">{{ rows().length }} {{ entityLabel() }}</span>
        }
      </header>

      @if (!rows().length) {
        <p class="muted ml-empty">{{ emptyText() }}</p>
      } @else {
        <ul class="ml-list">
          @for (row of rows(); track row.item.entity_id) {
            <li>
              <button type="button" class="ml-row" (click)="pick.emit(row.item)">
                <span class="entity mono">{{ row.item.entity_id }}</span>
                <span class="band" [attr.data-band]="row.item.risk_band">{{ row.pct }}%</span>
                <div class="reasons">
                  @for (r of row.reasons; track r.feature) {
                    <span class="reason mono" [attr.data-dir]="r.impact >= 0 ? 'up' : 'down'">
                      {{ r.label }}
                    </span>
                  }
                </div>
              </button>
            </li>
          }
        </ul>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .ml-risk {
      border: 1px solid var(--border);
      border-radius: var(--r-md, 10px);
      padding: var(--sp-4);
      background: var(--surface, var(--bg));
    }
    .ml-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--sp-3);
      margin-bottom: var(--sp-3);
    }
    .ml-head h3 {
      margin: 0;
      font-size: var(--fs-md);
      font-weight: var(--fw-semibold, 600);
    }
    .ml-sub,
    .ml-empty {
      font-size: var(--fs-xs);
      margin: 0;
    }
    .ml-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .ml-row {
      width: 100%;
      display: grid;
      grid-template-columns: minmax(110px, 1fr) auto minmax(0, 2fr);
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-2) var(--sp-3);
      border: 1px solid transparent;
      border-radius: var(--r-sm, 6px);
      background: transparent;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .ml-row:hover {
      border-color: var(--border);
      background: color-mix(in srgb, var(--fg-3) 8%, transparent);
    }
    .entity {
      font-size: var(--fs-sm);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .band {
      font-size: var(--fs-xs);
      font-weight: 600;
      padding: 2px 8px;
      border-radius: 999px;
      background: color-mix(in srgb, var(--ok) 16%, transparent);
      color: var(--ok);
    }
    .band[data-band='medium'] {
      background: color-mix(in srgb, var(--warn) 16%, transparent);
      color: var(--warn);
    }
    .band[data-band='high'] {
      background: color-mix(in srgb, var(--danger) 16%, transparent);
      color: var(--danger);
    }
    .reasons {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-1);
    }
    .reason {
      font-size: var(--fs-xs);
      padding: 1px 6px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--fg-3) 10%, transparent);
    }
    .reason[data-dir='up'] {
      color: var(--danger);
    }
    .reason[data-dir='down'] {
      color: var(--ok);
    }
  `,
})
export class MlRiskTable {
  readonly title = input<string>('Risk scores');
  readonly entityLabel = input<string>('entities');
  readonly emptyText = input<string>('No scored entities yet.');
  readonly scores = input<readonly MlEntityScoreResult[]>([]);
  readonly maxRows = input<number>(12);
  readonly pick = output<MlEntityScoreResult>();

  protected readonly rows = computed(() =>
    [...this.scores()]
      .sort((a, b) => b.score - a.score)
      .slice(0, this.maxRows())
      .map((item) => ({
        item,
        pct: Math.round(item.score * 100),
        reasons: item.reasons.map((r) => formatReason(r)),
      })),
  );
}

function formatReason(r: MlFeatureContribution): MlFeatureContribution & { label: string } {
  const sign = r.impact >= 0 ? '+' : '';
  const pts = Math.round(r.impact * 100);
  return { ...r, label: `${r.feature} (${sign}${pts}%)` };
}
