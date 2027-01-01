// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Sparkline } from '../ui/sparkline';
import type { ExecutiveKpi, QuickAnswer } from './executive-model';

/**
 * Home's Executive Overview: always visible above Needs a look and Your data.
 */
@Component({
  selector: 'app-executive-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Sparkline],
  template: `
    <section class="section" aria-labelledby="exec-title">
      <div class="section-head row">
        <div>
          <span class="eyebrow">01 · Executive overview</span>
          <h2 id="exec-title" class="section-title">At a glance</h2>
        </div>
      </div>

      @if (loading()) {
        <div class="skeleton ribbon-skeleton"></div>
      } @else {
        @if (kpis().length) {
          <div class="ribbon" aria-label="Executive metrics">
            @for (kpi of kpis(); track kpi.id) {
              @if (kpi.link; as link) {
                <a
                  class="cell clickable"
                  [routerLink]="link.path"
                  [queryParams]="link.query ?? null"
                  [fragment]="link.fragment"
                  [attr.data-tone]="kpi.tone"
                >
                  <div class="cell-top">
                    <span class="cell-label">
                      @if (kpi.tone !== 'neutral') {
                        <span class="tone-dot" aria-hidden="true"></span>
                      }
                      {{ kpi.label }}
                    </span>
                    @if (kpi.delta) {
                      <span class="delta mono" [attr.data-tone]="kpi.tone">{{ kpi.delta }}</span>
                    }
                  </div>
                  <div class="cell-mid">
                    <span class="cell-value">{{ kpi.value }}</span>
                    @if (kpi.spark?.length) {
                      <app-sparkline class="cell-spark" [values]="kpi.spark!" />
                    }
                  </div>
                  <span class="cell-sub muted">{{ kpi.sub }}</span>
                </a>
              } @else {
                <div class="cell" [attr.data-tone]="kpi.tone">
                  <div class="cell-top">
                    <span class="cell-label">
                      @if (kpi.tone !== 'neutral') {
                        <span class="tone-dot" aria-hidden="true"></span>
                      }
                      {{ kpi.label }}
                    </span>
                    @if (kpi.delta) {
                      <span class="delta mono" [attr.data-tone]="kpi.tone">{{ kpi.delta }}</span>
                    }
                  </div>
                  <div class="cell-mid">
                    <span class="cell-value">{{ kpi.value }}</span>
                    @if (kpi.spark?.length) {
                      <app-sparkline class="cell-spark" [values]="kpi.spark!" />
                    }
                  </div>
                  <span class="cell-sub muted">{{ kpi.sub }}</span>
                </div>
              }
            }
          </div>
        }

        @if (answers().length) {
          <div class="qa-grid" aria-label="Quick answers">
            @for (a of answers(); track a.id) {
              @if (a.link; as link) {
                <a
                  class="qa-card clickable"
                  [routerLink]="link.path"
                  [queryParams]="link.query ?? null"
                  [fragment]="link.fragment"
                  [attr.data-tone]="a.tone"
                >
                  <div class="qa-head">
                    <span class="eyebrow qa-q">
                      @if (a.tone !== 'neutral') {
                        <span class="tone-dot" aria-hidden="true"></span>
                      }
                      {{ a.question }}
                    </span>
                    <span class="arrow" aria-hidden="true">→</span>
                  </div>
                  <strong class="qa-answer">{{ a.answer }}</strong>
                  <span class="qa-detail muted">{{ a.detail }}</span>
                </a>
              } @else {
                <div class="qa-card" [attr.data-tone]="a.tone">
                  <div class="qa-head">
                    <span class="eyebrow qa-q">
                      @if (a.tone !== 'neutral') {
                        <span class="tone-dot" aria-hidden="true"></span>
                      }
                      {{ a.question }}
                    </span>
                  </div>
                  <strong class="qa-answer">{{ a.answer }}</strong>
                  <span class="qa-detail muted">{{ a.detail }}</span>
                </div>
              }
            }
          </div>
        }
      }
    </section>
  `,
  styles: `
    .section {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .section-head.row {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: var(--sp-4);
      flex-wrap: wrap;
    }
    .section-head .eyebrow {
      display: block;
      margin-bottom: var(--sp-1);
    }
    .section-title {
      font-size: var(--fs-xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
    }
    .ribbon-skeleton {
      height: 112px;
      border-radius: var(--r-lg);
    }
    .ribbon {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      overflow: hidden;
    }
    .cell {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      padding: var(--sp-4) var(--sp-5);
      border-left: 1px solid var(--line);
      margin-left: -1px;
      text-decoration: none;
      color: inherit;
      min-width: 0;
      transition: background var(--t-fast) var(--ease);
    }
    .cell.clickable:hover {
      background: var(--hover);
    }
    .cell-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .cell-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-xs);
      color: var(--fg-2);
      font-weight: var(--fw-medium);
    }
    .cell-mid {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--sp-3);
    }
    .cell-value {
      font-size: var(--fs-2xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      line-height: 1.1;
    }
    .cell-spark {
      width: 72px;
      height: 24px;
      flex: none;
      color: var(--fg-2);
    }
    .cell-sub {
      font-size: var(--fs-xs);
      line-height: 1.35;
    }
    .delta {
      font-size: var(--fs-xs);
      padding: 1px 7px;
      border-radius: var(--r-pill);
      background: color-mix(in srgb, var(--fg-3) 12%, transparent);
      color: var(--fg-2);
    }
    .delta[data-tone='ok'] {
      color: var(--ok);
      background: color-mix(in srgb, var(--ok) 12%, transparent);
    }
    .delta[data-tone='warn'] {
      color: var(--warn);
      background: color-mix(in srgb, var(--warn) 14%, transparent);
    }
    .delta[data-tone='danger'] {
      color: var(--danger);
      background: color-mix(in srgb, var(--danger) 12%, transparent);
    }
    .tone-dot {
      flex: none;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    [data-tone='ok'] .tone-dot {
      background: var(--ok);
    }
    [data-tone='warn'] .tone-dot {
      background: var(--warn);
    }
    [data-tone='danger'] .tone-dot {
      background: var(--danger);
    }

    .qa-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: var(--sp-3);
    }
    .qa-card {
      display: flex;
      flex-direction: column;
      gap: var(--sp-1);
      padding: var(--sp-4) var(--sp-5);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      text-decoration: none;
      color: inherit;
      transition:
        border-color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    .qa-card.clickable:hover {
      border-color: var(--line-strong);
      background: var(--hover);
    }
    .qa-card.clickable:hover .arrow {
      transform: translateX(3px);
      color: var(--fg);
    }
    .qa-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .qa-q {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .qa-answer {
      font-size: var(--fs-md);
      font-weight: var(--fw-strong);
      margin-top: 2px;
    }
    .qa-detail {
      font-size: var(--fs-sm);
      line-height: 1.4;
    }
    .arrow {
      flex: none;
      color: var(--fg-3);
      transition:
        transform var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }

    @media (max-width: 640px) {
      .cell {
        border-left: 0;
        border-top: 1px solid var(--line);
        margin-left: 0;
        margin-top: -1px;
      }
    }
  `,
})
export class ExecutiveOverview {
  readonly kpis = input<readonly ExecutiveKpi[]>([]);
  readonly answers = input<readonly QuickAnswer[]>([]);
  readonly loading = input(false);
}
