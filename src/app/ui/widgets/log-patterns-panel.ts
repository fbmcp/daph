// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { DecimalPipe, PercentPipe } from '@angular/common';
import type { LogPatternCluster } from '../../data/models/hygiene';

/**
 * Pure presentational panel showing Drain-clustered log templates with novelty badges,
 * volume shares, baseline lift, and one-click drill-down into matching raw records.
 */
@Component({
  selector: 'app-log-patterns-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DecimalPipe, PercentPipe],
  template: `
    @if (loading() && !clusters().length) {
      <div class="skeleton" style="height: 180px"></div>
    } @else if (!clusters().length) {
      <p class="muted empty">No log patterns found in this window.</p>
    } @else {
      <div class="pat-wrap panel">
        <div class="pat-meta muted">
          Grouped {{ totalLines() | number }} sampled lines into {{ clusters().length }} templates.
          Click a pattern to filter matching records.
        </div>
        <table class="tbl">
          <thead>
            <tr>
              <th>Pattern template</th>
              <th class="num">Count</th>
              <th class="num">Share</th>
              <th class="num">vs. prior</th>
            </tr>
          </thead>
          <tbody>
            @for (c of clusters(); track c.id) {
              <tr class="row" (click)="picked.emit(c)">
                <td>
                  <div class="tpl mono">
                    @if (c.isNew) {
                      <span class="badge new">New</span>
                    } @else if (c.lift !== null && c.lift !== undefined && c.lift >= 2) {
                      <span class="badge spike">Spike</span>
                    }
                    {{ c.template }}
                  </div>
                  @if (c.sources.length) {
                    <div class="sources muted mono">{{ c.sources.join(', ') }}</div>
                  }
                </td>
                <td class="num mono">{{ c.count | number }}</td>
                <td class="num mono">
                  <div class="share-cell">
                    <span>{{ c.share | percent: '1.0-1' }}</span>
                    <span class="bar"><i [style.width.%]="c.share * 100"></i></span>
                  </div>
                </td>
                <td class="num mono">
                  @if (c.isNew) {
                    <span class="new-txt">new</span>
                  } @else if (c.lift !== null && c.lift !== undefined) {
                    {{ c.lift | number: '1.1-1' }}×
                  } @else {
                    —
                  }
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
  `,
  styles: `
    .pat-wrap {
      overflow-x: auto;
    }
    .pat-meta {
      padding: var(--sp-3);
      font-size: var(--fs-xs);
      border-bottom: 1px solid var(--line);
    }
    .tbl {
      width: 100%;
      border-collapse: collapse;
      font-size: var(--fs-sm);
    }
    .tbl th,
    .tbl td {
      padding: var(--sp-3);
      border-bottom: 1px solid var(--line);
      text-align: left;
      vertical-align: top;
    }
    .num {
      text-align: right;
      white-space: nowrap;
    }
    .row {
      cursor: pointer;
    }
    .row:hover {
      background: var(--bg-2);
    }
    .tpl {
      font-size: var(--fs-xs);
      word-break: break-word;
    }
    .sources {
      font-size: 11px;
      margin-top: 3px;
    }
    .badge {
      display: inline-block;
      padding: 1px 6px;
      margin-right: 6px;
      border-radius: var(--r-pill);
      font-size: 10px;
      font-family: var(--font-sans);
      border: 1px solid var(--line);
    }
    .badge.new {
      border-color: var(--accent);
      color: var(--accent);
    }
    .badge.spike {
      border-color: var(--warn);
      color: var(--warn);
    }
    .new-txt {
      color: var(--accent);
    }
    .share-cell {
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .bar {
      display: inline-block;
      width: 48px;
      height: 6px;
      background: var(--line);
      border-radius: 3px;
      overflow: hidden;
    }
    .bar i {
      display: block;
      height: 100%;
      background: var(--fg-2);
    }
    .empty {
      padding: var(--sp-4) 0;
      font-size: var(--fs-sm);
    }
  `,
})
export class LogPatternsPanel {
  readonly totalLines = input(0);
  readonly clusters = input<readonly LogPatternCluster[]>([]);
  readonly loading = input(false);
  readonly picked = output<LogPatternCluster>();
}
