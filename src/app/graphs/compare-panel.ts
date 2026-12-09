// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { WorkflowDto } from '../api/generated/models';
import { DataService } from '../core/data';
import { datasetOf, linkedBy } from '../core/dataset';
import { Tip } from '../ui/tip';
import { answer, columnsOf, Column, Group, strength, toRequest } from './compare';
import { measureText } from './measures';

const MOST_STUDENTS = 30;

/**
 * Asks one question across linked workflows (docs/features/subjects.md, "Comparing"): pick what to read for each
 * subject on the left and on the right, and fbmcp-c joins them by the subject field. Two numbers give bands (the
 * lowest fifth by grade, …) with the average and the share above 0 on the other side, and r; a category gives one
 * row per value. Clicking a row lists its subjects.
 */
@Component({
  selector: 'app-compare-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Tip],
  template: `
    <section class="panel wrap">
      <div class="panel-head">
        <h2>Compare</h2>
        <span class="faint hint">Do {{ many() }} with a high … also have a high …?</span>
      </div>
      @if (columns().length > 1) {
        <div class="controls">
          <label>
            <span class="faint">Group {{ many() }} by</span>
            <select class="input" aria-label="Group by" (change)="x.set($any($event.target).value)">
              @for (c of columns(); track c.name) {
                <option [value]="c.name" [selected]="c.name === xCol()?.name">{{ c.label }}</option>
              }
            </select>
          </label>
          <label>
            <span class="faint">and look at</span>
            <select class="input" aria-label="Look at" (change)="y.set($any($event.target).value)">
              @for (c of numeric(); track c.name) {
                <option [value]="c.name" [selected]="c.name === yCol()?.name">{{ c.label }}</option>
              }
            </select>
          </label>
        </div>
        @if (result.error()) {
          <div class="error-box">{{ message() }}</div>
        } @else if (result.value(); as a) {
          <p class="sum">
            @if (a.mode === 'bands') {
              <strong>{{ strength(a.r) }}</strong>
              @if (a.r !== null) {
                <span class="mono faint"> (r = {{ a.r.toFixed(2) }})</span>
              }
              ·
            }
            {{ a.left.used.toLocaleString() }} of {{ a.left.total.toLocaleString() }} {{ many() }}
            @if (a.left.noX || a.left.noY) {
              <span class="faint">
                ({{ a.left.noX }} without {{ xCol()?.label }}, {{ a.left.noY }} without
                {{ yCol()?.label }})</span
              >
            }
          </p>
          @if (a.groups.length) {
            <table class="groups">
              <thead>
                <tr>
                  <th>{{ a.mode === 'bands' ? 'Band of ' + xCol()?.label : xCol()?.label }}</th>
                  <th class="r">{{ cap(many()) }}</th>
                  <th class="r">Average</th>
                  <th class="r" title="Middle half of the values">25th–75th</th>
                  @if (yCol()?.kind === 'count') {
                    <th class="r">With any</th>
                  }
                  <th class="bar-col"></th>
                </tr>
              </thead>
              <tbody>
                @for (g of a.groups; track g.label) {
                  <tr class="pick" [class.on]="open() === g.label" (click)="toggle(g.label)">
                    <td class="data">{{ g.label }}</td>
                    <td class="r data">{{ g.n.toLocaleString() }}</td>
                    <td class="r data">{{ text(g.mean) }}</td>
                    <td class="r data faint">{{ text(g.q1) }}–{{ text(g.q3) }}</td>
                    @if (yCol()?.kind === 'count') {
                      <td class="r data">{{ (g.shareAbove0 * 100).toFixed(0) }}%</td>
                    }
                    <td class="bar-col">
                      <span class="bar" [appTip]="tip(g)"
                        ><span [style.width.%]="width(g, a.groups)"></span
                      ></span>
                    </td>
                  </tr>
                  @if (open() === g.label) {
                    <tr class="who">
                      <td [attr.colspan]="6">
                        @for (s of g.subjects.slice(0, most); track s) {
                          <a
                            class="mono chip"
                            routerLink="/subject"
                            [queryParams]="{ field: field(), id: s }"
                            >{{ s }}</a
                          >
                        }
                        @if (g.subjects.length > most) {
                          <span class="faint">and {{ g.subjects.length - most }} more</span>
                        }
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          } @else {
            <p class="muted note">No {{ many() }} have both values.</p>
          }
        } @else {
          <div class="skeleton" style="height: 120px"></div>
        }
      } @else {
        <p class="muted note">
          Nothing to compare: the linked workflows have no measures or dimensions.
        </p>
      }
    </section>
  `,
  styles: `
    .wrap {
      margin-bottom: 18px;
    }
    .hint {
      font-size: 12px;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      padding: 10px 16px;
      border-bottom: 1px solid var(--line);
      font-size: 13px;
    }
    .controls label {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .sum,
    .note {
      margin: 0;
      padding: 10px 16px;
      font-size: 13px;
    }
    .groups {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .groups th,
    .groups td {
      padding: 6px 16px;
      border-bottom: 1px solid var(--line);
      text-align: left;
      white-space: nowrap;
    }
    .r {
      text-align: right !important;
    }
    .pick {
      cursor: pointer;
    }
    .pick:hover td,
    .pick.on td {
      background: var(--hover);
    }
    .bar-col {
      width: 30%;
    }
    .bar {
      display: block;
      height: 8px;
      border-radius: 4px;
      background: var(--line);
      overflow: hidden;
    }
    .bar > span {
      display: block;
      height: 100%;
      background: var(--accent);
    }
    .who td {
      white-space: normal;
      padding-top: 8px;
      padding-bottom: 8px;
    }
    .chip {
      display: inline-block;
      margin: 2px 8px 2px 0;
      font-size: 12px;
    }
  `,
})
export class ComparePanel {
  /** The subject field the workflows share. */
  readonly field = input.required<string>();
  readonly workflows = input.required<readonly WorkflowDto[]>();

  private readonly data = inject(DataService);
  protected readonly most = MOST_STUDENTS;
  protected readonly strength = strength;

  protected readonly x = signal('');
  protected readonly y = signal('');
  protected readonly open = signal<string | null>(null);

  private readonly linked = computed(() => linkedBy(this.workflows(), this.field()));
  protected readonly many = computed(() => {
    const l = this.linked()[0];
    return `${(l ? datasetOf(this.workflows().find((w) => w.id === l.id)).subject?.label : 'subject') ?? 'subject'}s`.toLowerCase();
  });

  /** Everything the linked workflows can say about one subject. */
  protected readonly columns = computed<Column[]>(() =>
    this.linked().flatMap((l) => {
      const w = this.workflows().find((x) => x.id === l.id);
      return w ? columnsOf(l.id, datasetOf(w), { one: l.one, many: l.many }) : [];
    }),
  );
  protected readonly numeric = computed(() => this.columns().filter((c) => c.numeric));

  /** The pick, or a sensible start: the first measure on the left's workflow against another workflow's count. */
  protected readonly yCol = computed(() => {
    const n = this.numeric();
    return (
      n.find((c) => c.name === this.y()) ??
      n.find((c) => c.kind === 'count' && c.workflow !== this.xCol()?.workflow) ??
      n[0]
    );
  });
  protected readonly xCol = computed(() => {
    const cs = this.columns();
    const picked = cs.find((c) => c.name === this.x());
    if (picked) return picked;
    const firstMeasure = cs.find((c) => c.kind === 'mean');
    return firstMeasure ?? cs[0];
  });

  protected readonly result = resource({
    params: () => {
      const x = this.xCol();
      const y = this.yCol();
      return x && y && x.name !== y.name ? { x, y, field: this.field() } : undefined;
    },
    loader: async ({ params }) => {
      const cols = [params.x, params.y];
      const dto = await this.data.join({ columns: cols.map(toRequest) });
      this.open.set(null);
      return answer(dto.items, params.x, params.y);
    },
  });

  protected message(): string {
    const e = this.result.error() as { error?: { detail?: string }; message?: string } | undefined;
    return 'The comparison could not be loaded. ' + (e?.error?.detail ?? e?.message ?? '');
  }

  protected toggle(label: string): void {
    this.open.update((o) => (o === label ? null : label));
  }

  protected text = measureText;
  protected cap(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  /** A bar: the average against the highest average. */
  protected width(g: Group, all: readonly Group[]): number {
    const top = Math.max(...all.map((x) => x.mean), 1e-9);
    return Math.max(2, (g.mean / top) * 100);
  }

  protected tip(g: Group): string {
    return `${g.label}\n${g.n} ${this.many()}\naverage ${measureText(g.mean)}, median ${measureText(g.median)}`;
  }
}
