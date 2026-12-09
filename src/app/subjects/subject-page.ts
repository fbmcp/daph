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
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data';
import { datasetOf, linkedBy } from '../core/dataset';
import { mainMeasure } from '../overview/datasets';
import { measureText } from '../graphs/measures';
import { ComparePanel } from '../graphs/compare-panel';
import { RowsTable } from '../graphs/rows-table';

/**
 * One subject (a student, say) across every workflow whose `dataset.subject` names the same field
 * (docs/features/subjects.md): its rows in each, newest data first. Route `/subject?field=student_id&id=STU-0412`.
 */
@Component({
  selector: 'app-subject-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RowsTable, RouterLink, ComparePanel],
  template: `
    <div class="head">
      <h1>
        {{ label() }}
        @if (id(); as v) {
          <span class="mono">{{ v }}</span>
        }
      </h1>
      <p class="muted sub">
        @if (linked().length) {
          Across {{ linked().length }} linked
          {{ linked().length === 1 ? 'workflow' : 'workflows' }}, by
          <span class="mono">{{ field() }}</span>
        } @else if (workflows.hasValue()) {
          No workflow names <span class="mono">{{ field() || 'a subject' }}</span> as its subject.
        }
      </p>
    </div>

    <form class="find" role="search" (submit)="$event.preventDefault(); find(box.value)">
      <label class="field">
        <span class="label">Search {{ plural().toLowerCase() }}</span>
        <input
          #box
          class="input mono"
          type="search"
          [value]="search()"
          [placeholder]="'Part of the ' + (field() || 'id') + '…'"
          (input)="search.set(box.value)"
        />
      </label>
      <button class="btn primary" type="submit">Open</button>
    </form>

    @if (!id() && field() && workflows.hasValue() && linked().length > 1) {
      <app-compare-panel [field]="field()" [workflows]="workflows.value()" />
    }

    @if (!id()) {
      @if (list.hasValue()) {
        <table class="list">
          <thead>
            <tr>
              <th>{{ label() }}</th>
              <th class="num">{{ listWords() }}</th>
              @if (measure()) {
                <th class="num">Average {{ measure() }}</th>
              }
            </tr>
          </thead>
          <tbody>
            @for (r of list.value(); track r.value) {
              <tr>
                <td>
                  <a
                    class="mono"
                    routerLink="/subject"
                    [queryParams]="{ field: field(), id: r.value }"
                    >{{ r.value }}</a
                  >
                </td>
                <td class="num">{{ r.n }}</td>
                @if (measure()) {
                  <td class="num">{{ r.mean }}</td>
                }
              </tr>
            } @empty {
              <tr>
                <td colspan="3" class="muted">No {{ plural().toLowerCase() }} match.</td>
              </tr>
            }
          </tbody>
        </table>
        @if (list.value().length === pageSize) {
          <p class="faint">The first {{ pageSize }}. Type in the box to narrow them.</p>
        }
      } @else if (list.isLoading()) {
        <p class="muted">Loading…</p>
      }
    }

    @if (id(); as v) {
      @for (w of linked(); track w.id) {
        <section class="block">
          <div class="block-head">
            <h2>
              <a routerLink="/explore" [queryParams]="{ wf: w.id }" class="mono">{{ w.id }}</a>
            </h2>
            <span class="faint">{{ w.many }}</span>
          </div>
          <app-rows-table
            [workflow]="w.id"
            [untimed]="true"
            [sourceLabel]="w.sourceLabel"
            [words]="{ one: w.one, many: w.many }"
            [attrs]="filter()"
            (open)="openRow(w.id, $event)"
          />
        </section>
      }
    } @else if (linked().length) {
      <p class="muted">
        Type an id above, or open a {{ label().toLowerCase() }} from a row in Explore.
      </p>
    }
  `,
  styles: `
    .head {
      margin-bottom: 14px;
    }
    .head h1 {
      margin: 0;
      display: flex;
      gap: 10px;
      align-items: baseline;
    }
    .find {
      display: flex;
      gap: 8px;
      align-items: flex-end;
      margin-bottom: 18px;
      max-width: 560px;
    }
    .find .field {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 13px;
    }
    .label {
      font-weight: 500;
    }
    .list {
      border-collapse: collapse;
      min-width: 360px;
      margin-bottom: 12px;
    }
    .list th,
    .list td {
      padding: 6px 14px 6px 0;
      text-align: left;
      border-bottom: 1px solid var(--line, rgba(128, 128, 128, 0.25));
    }
    .list .num {
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
    .block {
      margin-bottom: 22px;
    }
    .block-head {
      display: flex;
      gap: 10px;
      align-items: baseline;
      margin-bottom: 8px;
    }
    .block-head h2 {
      margin: 0;
      font-size: 15px;
    }
  `,
})
export class SubjectPage {
  /** The subject field, from the URL: `field`. */
  readonly field = input<string>('');
  /** The subject's value, from the URL: `id`. */
  readonly id = input<string>();

  private readonly data = inject(DataService);
  private readonly router = inject(Router);

  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  /** The workflows linked by the field, by id. */
  protected readonly linked = computed(() => linkedBy(this.workflows.value() ?? [], this.field()));
  protected readonly label = computed(() => this.linked()[0]?.label ?? 'Subject');
  protected readonly filter = computed(() => ({ [this.field()]: this.id() ?? '' }));

  protected readonly pageSize = 50;
  protected readonly search = signal('');
  protected readonly plural = computed(() => `${this.label()}s`.replace(/ss$/, 's'));
  /** The workflow the list reads: the first linked one with a measure (average grades), else the first linked. */
  private readonly source = computed(() => {
    const ws = this.workflows.value() ?? [];
    const linked = this.linked();
    for (const l of linked) {
      const w = ws.find((x) => x.id === l.id);
      const m = w ? mainMeasure(datasetOf(w)) : undefined;
      if (m) return { id: l.id, measure: m, many: l.many };
    }
    return linked[0] ? { id: linked[0].id, measure: undefined, many: linked[0].many } : null;
  });
  protected readonly measure = computed(() => this.source()?.measure);
  protected readonly listWords = computed(() => {
    const m = this.source()?.many ?? 'rows';
    return m.charAt(0).toUpperCase() + m.slice(1);
  });
  /** The subjects to pick from, by their value; the search narrows them. */
  protected readonly list = resource({
    params: () => {
      const src = this.source();
      return src && this.field() && !this.id()
        ? { src, field: this.field(), q: this.search().trim() }
        : undefined;
    },
    loader: async ({ params }) => {
      const page = await this.data.measures({
        Workflow: params.src.id,
        Dimension: params.field,
        Measure: params.src.measure,
        Search: params.q || undefined,
        PageSize: this.pageSize,
      });
      return page.items.map((i) => ({
        value: i.value,
        n: Number(i.n).toLocaleString('en-US'),
        mean: params.src.measure ? measureText(i.mean) : '',
      }));
    },
  });

  protected find(v: string): void {
    const id = v.trim();
    void this.router.navigate(['/subject'], {
      queryParams: { field: this.field(), id: id || null },
    });
  }

  protected openRow(workflow: string, row: string): void {
    void this.router.navigate(['/explore'], { queryParams: { wf: workflow, row } });
  }
}
