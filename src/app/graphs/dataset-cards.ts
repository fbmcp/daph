// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { DatasetHeadline } from '../overview/datasets';

/**
 * The workflows the all-workflows heatmap cannot draw: records and measurements have no usual day, so a row of cells
 * would be empty or meaningless. One card each, to open the workflow's own analysis (docs/features/graphs.md).
 */
@Component({
  selector: 'app-dataset-cards',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <h2>Datasets</h2>
      <span class="faint hint">Read as they are, with no usual day. Open one to analyze it.</span>
    </div>
    <div class="cards">
      @for (d of items(); track d.id) {
        <button class="card" type="button" (click)="pick.emit(d.id)" [title]="'Explore ' + d.id">
          <span class="top">
            <b class="mono name">{{ d.id }}</b>
            <span class="badge">{{ d.badge }}</span>
          </span>
          @if (d.description) {
            <span class="faint desc">{{ d.description }}</span>
          }
          <b class="data rows">{{ d.nums[0].value }} {{ d.nums[0].label.toLowerCase() }}</b>
          <span class="faint when">{{ d.when }}</span>
        </button>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
      margin-top: 20px;
    }
    .head {
      display: flex;
      align-items: baseline;
      gap: 10px;
      margin-bottom: 10px;
    }
    h2 {
      margin: 0;
      font-size: 15px;
      font-weight: 500;
    }
    .hint {
      font-size: 12.5px;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 12px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 14px 16px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-card);
      color: var(--fg);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .card:hover {
      border-color: var(--line-strong);
    }
    .card:hover .name {
      text-decoration: underline;
    }
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: 14px;
      font-weight: 500;
    }
    .badge {
      flex: none;
      padding: 1px 9px;
      border: 1px solid var(--line);
      border-radius: 999px;
      font-size: 11.5px;
      color: var(--fg-2);
      white-space: nowrap;
    }
    .desc,
    .when {
      font-size: 12px;
    }
    .rows {
      margin-top: 6px;
      font-size: 18px;
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class DatasetCards {
  readonly items = input.required<readonly DatasetHeadline[]>();
  readonly pick = output<string>();
}
