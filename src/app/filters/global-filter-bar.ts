// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  resource,
  signal,
} from '@angular/core';
import { DataService } from '../core/data';
import { SavedFilterStore } from '../core/saved-filter-store';
import { PRESETS } from '../graphs/view';
import { WorkflowPicker } from '../ui/workflow-picker';
import { FilterState } from './filter-state';
import {
  Condition,
  conditionText,
  fieldsOf,
  FieldInfo,
  fromSaved,
  GlobalFilter,
  inView,
  isEmptyFilter,
  reach,
  sameFilter,
  toSaved,
} from './global-filter';

const DAY_MS = 86_400_000;
const CUSTOM = 'custom';

/** What each filtered page does with the bar, shown when something is set. */
const SCOPE: Record<string, string> = {
  overview: 'Workflows narrow the cards. Time, source and conditions do not apply to the fixed 24-hour and usual-day numbers.',
  explore:
    'Time, workflows and source apply everywhere. A condition narrows the lines list when it has one value and every workflow in view has the field, and it narrows comparisons and subjects. The event charts count every line.',
  fleet: 'Workflows and source narrow the map. Time is the last 24 hours, and conditions do not apply to events.',
  subject: 'Time, workflows and conditions narrow the subjects through the shared subject field.',
};

/**
 * The filter bar under the top navigation (docs/features/filters.md): one time, workflows, source and any number of
 * conditions on dimensions and measures, for Overview, Explore, the fleet and subjects. It writes the URL through
 * `FilterState`; saved filters are the user's own, kept in fbmcp-c.
 */
@Component({
  selector: 'app-global-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [WorkflowPicker],
  host: { '(document:click)': 'outside($event)', '(document:keydown.escape)': 'closeAll()' },
  template: `
    <div class="row">
      <label class="field">
        <span class="faint">Time</span>
        <select class="input small" aria-label="Time" (change)="pickRange($any($event.target).value)">
          <option value="" [selected]="!filter().range && !custom()">Page default</option>
          @for (p of presets; track p.id) {
            <option [value]="p.id" [selected]="!custom() && filter().range === p.id">{{ p.label }}</option>
          }
          <option [value]="CUSTOM" [selected]="custom()">Dates…</option>
        </select>
      </label>
      @if (custom()) {
        <span class="field">
          <input class="input small mono" type="date" aria-label="First day (UTC)" [value]="days().from" (change)="setDays($any($event.target).value, days().to)" />
          <span class="faint">to</span>
          <input class="input small mono" type="date" aria-label="Last day (UTC)" [value]="days().to" (change)="setDays(days().from, $any($event.target).value)" />
        </span>
      }
      <div class="field">
        <span class="faint">Workflows</span>
        <app-workflow-picker
          [workflows]="workflowIds()"
          [selected]="filter().workflows"
          (selectedChange)="update({ workflows: $event })"
        />
      </div>
      <label class="field">
        <span class="faint">Source</span>
        <input
          class="input small mono"
          placeholder="All sources"
          aria-label="Source"
          [value]="filter().terminal ?? ''"
          (change)="update({ terminal: $any($event.target).value.trim() || undefined })"
          (keydown.enter)="$any($event.target).blur()"
        />
      </label>

      @for (c of filter().where; track c.field) {
        <span class="chip" [class.partial]="reachOf(c).has.length < reachOf(c).of">
          <span>{{ text(c) }}</span>
          <span class="faint reach" [title]="reachTitle(c)">{{ reachText(c) }}</span>
          <button type="button" class="x" [attr.aria-label]="'Remove ' + c.field" (click)="remove(c.field)">×</button>
        </span>
      }
      <span class="anchor">
        <button type="button" class="btn small" aria-haspopup="dialog" [attr.aria-expanded]="adding()" [disabled]="filter().where.length >= maxConditions" [title]="filter().where.length >= maxConditions ? 'At most ' + maxConditions + ' filters' : ''" (click)="toggleAdd($event)">
          + Filter
        </button>
        @if (adding()) {
          <div class="pop pop-menu" role="dialog" aria-label="Add a filter" (click)="$event.stopPropagation()">
            <label class="stack">
              <span class="faint">Field</span>
              <select class="input small" aria-label="Field" (change)="pickField($any($event.target).value)">
                <option value="">Pick a field…</option>
                @for (f of fields(); track f.field) {
                  <option [value]="f.field" [selected]="draftField() === f.field">
                    {{ f.label }} · {{ f.workflows.length }} of {{ view().length }}
                  </option>
                }
              </select>
            </label>
            @if (draftInfo(); as f) {
              <div class="modes" role="group" aria-label="How to filter">
                <button type="button" class="btn small" [class.primary]="mode() === 'values'" (click)="mode.set('values')">Is one of</button>
                <button type="button" class="btn small" [class.primary]="mode() === 'range'" (click)="mode.set('range')">Between</button>
              </div>
              @if (mode() === 'values') {
                <input class="input small" type="search" placeholder="Find a value…" aria-label="Find a value" [value]="valueQuery()" (input)="valueQuery.set($any($event.target).value)" />
                <ul class="values">
                  @for (v of values.value() ?? []; track v.value) {
                    <li>
                      <label>
                        <input type="checkbox" [checked]="draftValues().includes(v.value)" (change)="toggleValue(v.value)" />
                        <span>{{ v.value }}</span>
                        <span class="faint">{{ v.n }}</span>
                      </label>
                    </li>
                  } @empty {
                    <li class="faint">{{ values.isLoading() ? 'Loading…' : 'No values' }}</li>
                  }
                </ul>
              } @else {
                <div class="between">
                  <input class="input small" type="number" aria-label="From" placeholder="From" [value]="draftMin() ?? ''" (input)="draftMin.set(num($any($event.target).value))" />
                  <span class="faint">to</span>
                  <input class="input small" type="number" aria-label="To" placeholder="To" [value]="draftMax() ?? ''" (input)="draftMax.set(num($any($event.target).value))" />
                </div>
              }
              <p class="faint note">Applies to {{ f.workflows.length }} of {{ view().length }} datasets in view: {{ f.workflows.join(', ') }}.</p>
            }
            <div class="actions">
              <button type="button" class="btn small primary" [disabled]="!canAdd()" (click)="add()">Add</button>
              <button type="button" class="btn ghost small" (click)="adding.set(false)">Cancel</button>
            </div>
          </div>
        }
      </span>

      <span class="anchor">
        <button type="button" class="btn small" aria-haspopup="dialog" [attr.aria-expanded]="savedOpen()" (click)="toggleSaved($event)">
          {{ appliedName() ?? 'Saved' }}
        </button>
        @if (savedOpen()) {
          <div class="pop pop-menu" role="dialog" aria-label="Saved filters" (click)="$event.stopPropagation()">
            @for (s of store.filters(); track s.name) {
              <div class="saved">
                <button type="button" class="link" [class.on]="s.name === appliedName()" (click)="apply(s.name)">{{ s.name }}</button>
                <button type="button" class="x" [attr.aria-label]="'Delete ' + s.name" [disabled]="store.saving()" (click)="del(s.name)">×</button>
              </div>
            } @empty {
              <p class="faint note">Nothing saved yet.</p>
            }
            @if (!empty()) {
              <form class="save" (submit)="$event.preventDefault(); save()">
                <input class="input small" aria-label="Name" placeholder="Name this filter" maxlength="40" [value]="name()" (input)="name.set($any($event.target).value)" />
                <button type="submit" class="btn small primary" [disabled]="!name().trim() || store.saving()">{{ replacing() ? 'Replace' : 'Save' }}</button>
              </form>
            }
            @if (store.error(); as e) {
              <p class="problem" role="alert">{{ e }}</p>
            }
          </div>
        }
      </span>
      @if (!empty()) {
        <button type="button" class="btn ghost small" (click)="state.clear()">Clear</button>
      }
    </div>
    @if (!empty() && scope()) {
      <p class="scope faint">{{ scope() }}</p>
    }
  `,
  styles: `
    :host { display: block; padding: 8px 24px; border-bottom: 1px solid var(--line, rgba(128,128,128,.25)); }
    .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 14px; }
    .field { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; }
    .field input.mono { width: 130px; }
    .chip { display: inline-flex; align-items: center; gap: 6px; padding: 2px 4px 2px 10px; border: 1px solid var(--line, rgba(128,128,128,.35)); border-radius: 999px; font-size: 12.5px; }
    .chip.partial { border-style: dashed; }
    .reach { font-size: 11.5px; }
    .x { border: 0; background: none; cursor: pointer; font-size: 15px; line-height: 1; padding: 0 6px; color: inherit; opacity: .6; }
    .x:hover { opacity: 1; }
    .anchor { position: relative; display: inline-block; }
    .pop { position: absolute; top: calc(100% + 6px); left: 0; z-index: 30; width: 300px; max-width: calc(100vw - 32px); display: flex; flex-direction: column; gap: 10px; padding: 12px; max-height: none; }
    .stack { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
    .modes, .between, .actions, .save { display: flex; gap: 8px; align-items: center; }
    .between input { width: 100px; }
    .values { list-style: none; margin: 0; padding: 0; max-height: 200px; overflow: auto; font-size: 12.5px; }
    .values label { display: flex; gap: 8px; align-items: center; padding: 3px 0; cursor: pointer; }
    .values label span:nth-of-type(1) { flex: 1; overflow: hidden; text-overflow: ellipsis; }
    .note, .scope { margin: 0; font-size: 12px; }
    .scope { padding-top: 6px; }
    .saved { display: flex; align-items: center; justify-content: space-between; }
    .link { border: 0; background: none; cursor: pointer; padding: 4px 0; font: inherit; color: inherit; text-align: left; }
    .link.on { font-weight: 600; }
    .problem { margin: 0; font-size: 12px; color: var(--danger, #b3261e); }
  `,
})
export class GlobalFilterBar {
  protected readonly state = inject(FilterState);
  protected readonly store = inject(SavedFilterStore);
  private readonly data = inject(DataService);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly presets = PRESETS;
  protected readonly CUSTOM = CUSTOM;
  /** Each condition is a column of the comparison's join, which holds 8. */
  protected readonly maxConditions = 5;
  protected readonly filter = this.state.filter;
  protected readonly empty = this.state.empty;

  private readonly workflows = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.data.workflows(),
  });
  protected readonly workflowIds = computed(() =>
    (this.workflows.value() ?? []).map((w) => w.id).sort((a, b) => a.localeCompare(b)),
  );
  /** The workflows the filter reaches: the picked ones, else all. */
  protected readonly view = computed(() => inView(this.workflows.value() ?? [], this.filter()));
  protected readonly fields = computed<FieldInfo[]>(() => fieldsOf(this.view()));
  protected readonly scope = computed(() => SCOPE[this.state.page()] ?? '');

  // ----- Time -----
  private readonly picking = signal(false);
  private readonly draftDays = signal({ from: '', to: '' });
  protected readonly custom = computed(
    () => this.picking() || (!!this.filter().from && !!this.filter().to),
  );
  protected readonly days = computed(() => {
    const f = this.filter();
    if (f.from && f.to) return { from: f.from.slice(0, 10), to: lastDay(f.to) };
    return this.draftDays();
  });

  protected pickRange(v: string): void {
    if (v === CUSTOM) {
      this.picking.set(true);
      return;
    }
    this.picking.set(false);
    this.update({ range: v || undefined, from: undefined, to: undefined });
  }

  protected setDays(from: string, to: string): void {
    this.draftDays.set({ from, to });
    if (!from || !to || to < from) return;
    // The last day is included: the URL's `to` is the day after, like Explore's own range.
    this.update({ range: undefined, from, to: new Date(Date.parse(to + 'T00:00:00Z') + DAY_MS).toISOString().slice(0, 10) });
    this.picking.set(false);
  }

  protected update(change: Partial<GlobalFilter>): void {
    this.state.set({ ...this.filter(), ...change });
  }

  // ----- Conditions -----
  protected readonly adding = signal(false);
  protected readonly draftField = signal('');
  protected readonly mode = signal<'values' | 'range'>('values');
  protected readonly draftValues = signal<string[]>([]);
  protected readonly draftMin = signal<number | undefined>(undefined);
  protected readonly draftMax = signal<number | undefined>(undefined);
  protected readonly valueQuery = signal('');
  protected readonly draftInfo = computed(() => this.fields().find((f) => f.field === this.draftField()));

  /** The values of the field in the first workflow that has it, with row counts, for the picker. */
  protected readonly values = resource({
    params: () => {
      const f = this.draftInfo();
      return f && this.mode() === 'values'
        ? { workflow: f.workflows[0], field: f.field, q: this.valueQuery().trim() }
        : undefined;
    },
    loader: async ({ params }) => {
      const page = await this.data.measures({
        Workflow: params.workflow,
        Dimension: params.field,
        Search: params.q || undefined,
        PageSize: 50,
      });
      return page.items.map((i) => ({ value: i.value, n: Number(i.n).toLocaleString('en-US') }));
    },
  });

  protected readonly canAdd = computed(() =>
    !!this.draftInfo() &&
    (this.mode() === 'values'
      ? this.draftValues().length > 0
      : this.draftMin() !== undefined || this.draftMax() !== undefined),
  );

  protected toggleAdd(e: Event): void {
    e.stopPropagation();
    this.savedOpen.set(false);
    this.adding.update((v) => !v);
    if (this.adding()) this.resetDraft();
  }

  private resetDraft(): void {
    this.draftField.set('');
    this.draftValues.set([]);
    this.draftMin.set(undefined);
    this.draftMax.set(undefined);
    this.valueQuery.set('');
    this.mode.set('values');
  }

  protected pickField(field: string): void {
    this.draftField.set(field);
    this.draftValues.set([]);
    this.draftMin.set(undefined);
    this.draftMax.set(undefined);
    this.valueQuery.set('');
    // A measure has numbers, not a list of values.
    this.mode.set(this.fields().find((f) => f.field === field)?.role === 'measure' ? 'range' : 'values');
  }

  protected toggleValue(v: string): void {
    this.draftValues.update((a) => (a.includes(v) ? a.filter((x) => x !== v) : [...a, v]));
  }

  protected num(v: string): number | undefined {
    const n = v === '' ? NaN : Number(v);
    return Number.isFinite(n) ? n : undefined;
  }

  protected add(): void {
    const f = this.draftInfo();
    if (!f || !this.canAdd()) return;
    const c: Condition = { field: f.field };
    if (this.mode() === 'values') c.values = this.draftValues();
    else {
      if (this.draftMin() !== undefined) c.min = this.draftMin();
      if (this.draftMax() !== undefined) c.max = this.draftMax();
    }
    // One condition per field: a new one replaces the old.
    this.update({ where: [...this.filter().where.filter((x) => x.field !== f.field), c] });
    this.adding.set(false);
  }

  protected remove(field: string): void {
    this.update({ where: this.filter().where.filter((c) => c.field !== field) });
  }

  protected text(c: Condition): string {
    return conditionText(c, this.fields().find((f) => f.field === c.field)?.label ?? c.field);
  }

  protected reachOf(c: Condition) {
    return reach(c, this.view());
  }

  protected reachText(c: Condition): string {
    const r = this.reachOf(c);
    return r.has.length === r.of ? `all ${r.of}` : `${r.has.length} of ${r.of}`;
  }

  protected reachTitle(c: Condition): string {
    const r = this.reachOf(c);
    return r.has.length
      ? `Applies to ${r.has.join(', ')}. The other datasets in view do not have ${c.field} and are not narrowed by it.`
      : `No dataset in view has ${c.field}, so nothing is narrowed by it.`;
  }

  // ----- Saved filters -----
  protected readonly savedOpen = signal(false);
  protected readonly name = signal('');

  /** The saved filter that is the one on screen, if any. */
  protected readonly appliedName = computed(
    () => this.store.filters().find((s) => sameFilter(fromSaved(s), this.filter()))?.name ?? null,
  );
  protected readonly replacing = computed(() =>
    this.store.filters().some((s) => s.name.toLowerCase() === this.name().trim().toLowerCase()),
  );

  protected toggleSaved(e: Event): void {
    e.stopPropagation();
    this.adding.set(false);
    this.savedOpen.update((v) => !v);
    if (this.savedOpen()) void this.store.load();
  }

  protected apply(name: string): void {
    const s = this.store.filters().find((x) => x.name === name);
    if (!s) return;
    this.state.set(fromSaved(s));
    this.savedOpen.set(false);
  }

  protected async save(): Promise<void> {
    const name = this.name().trim();
    const entry = toSaved(name, this.filter());
    const ok = await this.store.save((list) => [
      ...list.filter((s) => s.name.toLowerCase() !== name.toLowerCase()),
      entry,
    ]);
    if (ok) this.name.set('');
  }

  protected async del(name: string): Promise<void> {
    await this.store.save((list) => list.filter((s) => s.name !== name));
  }

  protected closeAll(): void {
    this.adding.set(false);
    this.savedOpen.set(false);
  }

  protected outside(e: Event): void {
    if (!this.host.nativeElement.contains(e.target as Node)) this.closeAll();
  }
}

/** The last day shown for a `to` that is the day after it. */
function lastDay(to: string): string {
  const t = Date.parse(to.length === 10 ? to + 'T00:00:00Z' : to);
  return Number.isFinite(t) ? new Date(t - DAY_MS).toISOString().slice(0, 10) : '';
}

export { isEmptyFilter };
