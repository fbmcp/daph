// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
  output,
} from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import type { DashboardTile, TileKind } from '../data/dashboard-types';
import {
  CUSTOM_RANGE,
  EVERY_ROW_RANGE,
  LIMITS,
  MAX_DAYS,
  TILE_GROUPS,
  thresholdFields,
  TILE_RANGES,
  TileForm,
} from './spec';
import { DataClock } from '../core/data-clock';
import type { Thresholds } from '../overview/attention';
import { WorkflowPicker } from '../workflow-picker/workflow-picker';
import { TileCard } from './tile';
import { CHART_NAMES } from './tile-data';
import { TileFormBloc } from './tile-form.bloc';

/**
 * "Add tile": builds a tile from plain choices, without the assistant.
 * The preview reads real data as the user picks; fbmcp-c checks the tile before it is added.
 */
@Component({
  selector: 'app-tile-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [TileFormBloc],
  imports: [TileCard, WorkflowPicker],
  host: { '(document:keydown.escape)': 'escape($event)' },
  template: `
    <div class="scrim fade-in" (click)="closed.emit()"></div>
    <div class="dialog fade-in" role="dialog" aria-modal="true" [attr.aria-label]="heading()">
      <div class="form">
        <h2>{{ heading() }}</h2>

        <label class="field">
          <span>What to show</span>
          <select class="input" (change)="setKind($any($event.target).value)">
            @for (g of groups; track g.group) {
              <optgroup [label]="g.group">
                @for (k of g.kinds; track k.kind) {
                  <option [value]="k.kind" [selected]="form().kind === k.kind">
                    {{ k.label }}
                  </option>
                }
              </optgroup>
            }
          </select>
          <span class="faint kind-hint">{{ kindHint() }}</span>
        </label>

        @if (form().kind === 'note') {
          <label class="field">
            <span>Note</span>
            <textarea
              class="input"
              rows="5"
              maxlength="2000"
              placeholder="Who to call, what to check first…"
              [value]="form().note ?? ''"
              (input)="set('note', $any($event.target).value)"
            ></textarea>
          </label>
        }

        @if (hasWorkflow() && takesSet()) {
          <div class="field">
            <span>Workflows</span>
            <app-workflow-picker
              [workflows]="workflowIds()"
              [selected]="picked()"
              (selectedChange)="pickWorkflows($event)"
            />
            @if (form().kind === 'workflows' && picked().length === 1) {
              <span class="faint hint">A workflows tile shows all workflows, or 2 or more.</span>
            }
          </div>
        } @else if (hasWorkflow() && needs() !== 'rule') {
          <label class="field">
            <span>Workflow</span>
            <select class="input" (change)="set('workflow', $any($event.target).value)">
              @if (!needs()) {
                <option value="" [selected]="!form().workflow">All workflows</option>
              } @else {
                <option value="" disabled [selected]="!form().workflow">Pick a workflow</option>
              }
              @for (w of rowWorkflows(); track w.id) {
                <option [value]="w.id" [selected]="form().workflow === w.id">{{ w.id }}</option>
              }
            </select>
          </label>
        }

        @if (needs() === 'rule') {
          <label class="field">
            <span>Rule</span>
            <select class="input" (change)="pickRule($any($event.target).value)">
              <option value="" disabled [selected]="!form().rule">
                {{ choiceText(rules.value(), rules.isLoading(), 'rules') }}
              </option>
              @for (r of rules.value() ?? []; track r.workflow + ':' + r.rule) {
                <option
                  [value]="r.workflow + ':' + r.rule"
                  [selected]="form().workflow === r.workflow && form().rule === r.rule"
                >
                  {{ r.label }}
                </option>
              }
            </select>
          </label>
        }
        @if (needs() === 'category') {
          <label class="field">
            <span>Category</span>
            <select
              class="input"
              [disabled]="!form().workflow"
              (change)="set('category', $any($event.target).value)"
            >
              <option value="" disabled [selected]="!form().category">
                {{ choiceText(categories.value(), categories.isLoading(), 'categories') }}
              </option>
              @for (c of categories.value() ?? []; track c) {
                <option [value]="c" [selected]="form().category === c">{{ c }}</option>
              }
            </select>
          </label>
        }
        @if (needs() === 'attr') {
          <div class="pair">
            <label class="field grow">
              <span>Number</span>
              <select
                class="input"
                [disabled]="!form().workflow"
                (change)="set('attr', $any($event.target).value)"
              >
                <option value="" disabled [selected]="!form().attr">
                  {{ choiceText(attrs.value(), attrs.isLoading(), 'numbers') }}
                </option>
                @for (a of attrs.value() ?? []; track a) {
                  <option [value]="a" [selected]="form().attr === a">{{ a }}</option>
                }
              </select>
            </label>
            <label class="field">
              <span>Per bucket</span>
              <select class="input" (change)="set('agg', $any($event.target).value)">
                @for (a of aggs; track a.agg) {
                  <option [value]="a.agg" [selected]="form().agg === a.agg">{{ a.label }}</option>
                }
              </select>
            </label>
          </div>
        }

        @if (needs() === 'measure') {
          <div class="pair">
            <label class="field grow">
              <span>Value</span>
              <select
                class="input"
                [disabled]="!form().workflow"
                (change)="set('measure', $any($event.target).value)"
              >
                <option value="" [selected]="!form().measure">Count the rows</option>
                @for (m of measureChoices(); track m.value) {
                  <option [value]="m.value" [selected]="form().measure === m.value">
                    {{ m.label }}
                  </option>
                }
              </select>
            </label>
            @if (form().measure) {
              <label class="field">
                <span>Take the</span>
                <select class="input" (change)="set('measureAgg', $any($event.target).value)">
                  @for (a of measureAggs(); track a.agg) {
                    <option [value]="a.agg" [selected]="(form().measureAgg || 'avg') === a.agg">
                      {{ a.label }}
                    </option>
                  }
                </select>
              </label>
            }
          </div>
          <div class="pair">
            @if (linkedWorkflows().length) {
              <label class="field grow">
                <span>Group by a field of</span>
                <select class="input" (change)="setDimensionWorkflow($any($event.target).value)">
                  <option value="" [selected]="!form().dimensionWorkflow">
                    {{ form().workflow || 'this workflow' }}
                  </option>
                  @for (w of linkedWorkflows(); track w) {
                    <option [value]="w" [selected]="form().dimensionWorkflow === w">
                      {{ w }} (linked by {{ subjectField() }})
                    </option>
                  }
                </select>
              </label>
            }
            <label class="field grow">
              <span>Group by</span>
              <select class="input" (change)="set('dimension', $any($event.target).value)">
                @for (d of dimensionChoices(); track d.value) {
                  <option [value]="d.value" [selected]="(form().dimension ?? '') === d.value">
                    {{ d.label }}
                  </option>
                }
              </select>
            </label>
          </div>
          @if (form().measure && form().dimension && form().dimension !== '@source') {
            <div class="pair">
              @if (linkedWorkflows().length) {
                <label class="field grow">
                  <span>Then by a field of <span class="faint">(optional)</span></span>
                  <select class="input" (change)="setDimension2Workflow($any($event.target).value)">
                    <option value="" [selected]="!form().dimension2Workflow">
                      {{ form().workflow || 'this workflow' }}
                    </option>
                    @for (w of linkedWorkflows(); track w) {
                      <option [value]="w" [selected]="form().dimension2Workflow === w">
                        {{ w }}
                      </option>
                    }
                  </select>
                </label>
              }
              <label class="field grow">
                <span>
                  Then by
                  @if (!linkedWorkflows().length) {
                    <span class="faint">(optional: a grid of two factors)</span>
                  }
                </span>
                <select class="input" (change)="set('dimension2', $any($event.target).value)">
                  @for (d of dimension2Choices(); track d.value) {
                    <option [value]="d.value" [selected]="(form().dimension2 ?? '') === d.value">
                      {{ d.label }}
                    </option>
                  }
                </select>
              </label>
            </div>
          }
          @if (
            form().measure &&
            form().dimension &&
            form().dimension !== '@source' &&
            !form().dimension2
          ) {
            <label class="field">
              <span>Who the best are <span class="faint">(optional)</span></span>
              <select class="input" (change)="set('top', +$any($event.target).value)">
                <option value="0" [selected]="!form().top">Off: one value per group</option>
                @for (n of tops; track n) {
                  <option [value]="n" [selected]="form().top === n">
                    The top {{ n }} by this value, against everyone
                  </option>
                }
              </select>
            </label>
          }
          @if (form().dimensionWorkflow || form().dimension2) {
            <p class="faint hint">
              Each {{ subjectLabel().toLowerCase() }}'s own value is taken first, then grouped, so
              one with more rows does not count more.
            </p>
          }
        }

        @if (!status()) {
          @if (form().kind !== 'terminals' && form().kind !== 'measures') {
            <label class="field">
              <span>Source <span class="faint">(optional)</span></span>
              <input
                class="input mono"
                list="tile-form-sources"
                placeholder="All sources"
                [value]="form().terminal"
                (change)="set('terminal', $any($event.target).value.trim())"
              />
              <datalist id="tile-form-sources">
                @for (t of sources.value() ?? []; track t) {
                  <option [value]="t"></option>
                }
              </datalist>
            </label>
          }

          @if (form().kind === 'timeline' || limited()) {
            <div class="pair">
              @if (form().kind === 'timeline') {
                <label class="field grow">
                  <span>Split by</span>
                  <select class="input" (change)="set('by', $any($event.target).value)">
                    @for (c of splits(); track c.by) {
                      <option [value]="c.by" [selected]="split() === c.by">{{ c.label }}</option>
                    }
                  </select>
                </label>
              }
              @if (limited()) {
                <label class="field" [class.grow]="form().kind !== 'timeline'">
                  <span>{{ limitLabel() }}</span>
                  <select class="input" (change)="set('limit', +$any($event.target).value)">
                    @for (n of limits; track n) {
                      <option [value]="n" [selected]="shownLimit() === n">{{ n }}</option>
                    }
                  </select>
                </label>
              }
            </div>
          }

          @if (form().kind === 'timeline' || form().kind === 'attribute') {
            <label class="field">
              <span>Only rows containing text <span class="faint">(optional)</span></span>
              <input
                class="input"
                maxlength="200"
                placeholder="Any text"
                [value]="form().text ?? ''"
                (change)="set('text', $any($event.target).value)"
              />
            </label>
          }

          <div class="pair">
            <label class="field grow">
              <span>Time</span>
              <select class="input" (change)="pickRange($any($event.target).value)">
                @if (form().kind === 'measures') {
                  <option [value]="EVERY" [selected]="form().range === EVERY">
                    Every row (no time)
                  </option>
                }
                @for (r of ranges; track r.range) {
                  <option [value]="r.range" [selected]="form().range === r.range">
                    {{ r.label }}
                  </option>
                }
                <option [value]="CUSTOM" [selected]="form().range === CUSTOM">
                  {{ customLabel() ?? 'Custom dates…' }}
                </option>
              </select>
            </label>
            @if (charts().length > 1) {
              <label class="field grow">
                <span>Chart</span>
                <select class="input" (change)="set('chart', $any($event.target).value)">
                  @for (c of charts(); track c; let first = $first) {
                    <option
                      [value]="first ? '' : c"
                      [selected]="(form().chart || charts()[0]) === c"
                    >
                      {{ CHART_NAMES[c] }}
                    </option>
                  }
                </select>
              </label>
            }
          </div>
          @if (form().range === CUSTOM) {
            <div class="pair">
              <label class="field grow">
                <span>First day <span class="faint">(UTC)</span></span>
                <input
                  class="input mono"
                  type="date"
                  [value]="form().from ?? ''"
                  (change)="set('from', $any($event.target).value)"
                />
              </label>
              <label class="field grow">
                <span>Last day <span class="faint">(UTC)</span></span>
                <input
                  class="input mono"
                  type="date"
                  [value]="form().to ?? ''"
                  (change)="set('to', $any($event.target).value)"
                />
              </label>
            </div>
            @if (!datesOk()) {
              <p class="faint hint">
                Pick two days, the first one first, at most {{ MAX_DAYS }} days apart.
              </p>
            }
          }
          @if (older(); as o) {
            <p class="hint older">
              <span class="muted">
                No data in this time. The newest data{{
                  form().workflow ? ' of ' + form().workflow : ''
                }}
                is from {{ o.label }}.
              </span>
              <button class="btn small" type="button" (click)="useDays(o.from, o.to)">
                Use the 7 days up to {{ o.label }}
              </button>
            </p>
          }
        } @else if (form().kind !== 'note') {
          <p class="faint hint">
            Shows the present{{
              form().kind === 'attention' ? ': the last 24 hours against the usual day' : ''
            }}, so it has no time range.
          </p>
        }

        @if (comparable()) {
          <label class="check">
            <input
              type="checkbox"
              [checked]="form().compare"
              (change)="set('compare', $any($event.target).checked)"
            />
            Compare with the period before
          </label>
        }

        @if (thresholdFields().length) {
          <details class="thresholds" [open]="!!bloc.state().tile?.spec?.thresholds">
            <summary>Thresholds for this tile</summary>
            <p class="faint hint">An empty field keeps each workflow’s own value.</p>
            @for (f of thresholdFields(); track f.key) {
              <label class="field" [title]="f.hint">
                <span>{{ f.label }}</span>
                <input
                  class="input mono"
                  type="number"
                  step="any"
                  [min]="f.min"
                  [value]="form().thresholds?.[f.key] ?? ''"
                  (input)="setThreshold(f.key, $any($event.target).value)"
                />
              </label>
            }
          </details>
        }

        <label class="field">
          <span>Title</span>
          <input
            class="input"
            maxlength="80"
            [placeholder]="spec().title"
            [value]="title()"
            (input)="bloc.add({ type: 'titleTyped', title: $any($event.target).value })"
          />
        </label>

        @if (error(); as e) {
          <p class="error">{{ e }}</p>
        }
        <div class="actions">
          <button class="btn ghost small" (click)="closed.emit()">Cancel</button>
          <button class="btn primary small" [disabled]="!ready() || busy()" (click)="add()">
            {{ busy() ? 'Saving…' : editing() ? 'Save tile' : 'Add tile' }}
          </button>
        </div>
      </div>

      <div class="preview">
        <span class="faint label">Preview</span>
        @if (preview(); as t) {
          @for (x of [t]; track key()) {
            <app-tile [tile]="x" [height]="220" [askable]="false" />
          }
        } @else {
          <p class="muted empty">{{ missing() }} to see the tile.</p>
        }
      </div>
    </div>
  `,
  styles: `
    .thresholds {
      display: grid;
      gap: 8px;
      font-size: var(--fs-sm);
    }
    .scrim {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: rgb(0 0 0 / 0.28);
      backdrop-filter: blur(2px);
    }
    .dialog {
      position: fixed;
      z-index: 51;
      top: 6vh;
      left: 0;
      right: 0;
      margin-inline: auto;
      width: min(960px, 94vw);
      max-height: 88vh;
      overflow-y: auto;
      display: grid;
      grid-template-columns: minmax(0, 340px) minmax(0, 1fr);
      gap: 20px;
      padding: 20px;
      border-radius: 16px;
      background: var(--bg);
      box-shadow: var(--shadow-pop);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-lg);
      font-weight: var(--fw-medium);
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      min-width: 0;
    }
    .field > span {
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .pair {
      display: flex;
      gap: 10px;
    }
    .grow {
      flex: 1;
    }
    .check {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    textarea {
      resize: vertical;
      font: inherit;
    }
    .hint {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .kind-hint {
      font-size: var(--fs-xs);
      line-height: 1.4;
    }
    .older {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
      margin-top: 4px;
    }
    .error {
      margin: 0;
      color: var(--danger);
      font-size: var(--fs-sm);
    }
    .preview {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }
    .label {
      font-size: var(--fs-xs);
    }
    .empty {
      display: grid;
      place-items: center;
      min-height: 220px;
      margin: 0;
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
      font-size: var(--fs-sm);
    }
    @media (max-width: 720px) {
      .dialog {
        top: 3vh;
        max-height: 94vh;
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class TileFormDialog implements OnChanges {
  protected readonly bloc = inject(TileFormBloc);
  private readonly clock = inject(DataClock);

  /** A tile to change; unset adds a new one. */
  readonly tile = input<DashboardTile | null>(null);
  /** The checked tile, ready to add (or, when editing, to put in place of the old one, with its id). */
  readonly added = outputFromObservable(this.bloc.added);
  readonly closed = output<void>();

  protected readonly groups = TILE_GROUPS;
  protected readonly limits = LIMITS;
  protected readonly tops = [3, 5, 10, 20, 50] as const;
  protected readonly ranges = TILE_RANGES;
  protected readonly CUSTOM = CUSTOM_RANGE;
  protected readonly EVERY = EVERY_ROW_RANGE;
  protected readonly MAX_DAYS = MAX_DAYS;
  protected readonly CHART_NAMES = CHART_NAMES;
  protected readonly aggs = [
    { agg: 'avg', label: 'Average' },
    { agg: 'max', label: 'Highest' },
    { agg: 'min', label: 'Lowest' },
    { agg: 'last', label: 'Last' },
  ] as const;

  protected readonly form = this.bloc.form;
  protected readonly title = this.bloc.title;
  protected readonly busy = this.bloc.busy;
  protected readonly error = this.bloc.error;
  protected readonly editing = this.bloc.editing;
  protected readonly heading = this.bloc.heading;
  protected readonly kindHint = this.bloc.kindHint;
  protected readonly splits = this.bloc.splits;
  protected readonly split = this.bloc.split;
  protected readonly limited = this.bloc.limited;
  protected readonly shownLimit = this.bloc.shownLimit;
  protected readonly limitLabel = this.bloc.limitLabel;
  protected readonly customLabel = this.bloc.customLabel;
  protected readonly needs = this.bloc.needs;
  protected readonly ready = this.bloc.ready;
  protected readonly status = this.bloc.status;
  protected readonly hasWorkflow = this.bloc.hasWorkflow;
  protected readonly takesSet = this.bloc.takesSet;
  protected readonly picked = this.bloc.picked;
  protected readonly workflowIds = this.bloc.workflowIds;
  protected readonly comparable = this.bloc.comparable;
  protected readonly charts = this.bloc.charts;
  protected readonly spec = this.bloc.spec;
  protected readonly missing = this.bloc.missing;
  protected readonly preview = this.bloc.preview;
  protected readonly key = this.bloc.key;
  protected readonly workflows = this.bloc.workflows;
  protected readonly measureChoices = this.bloc.measureChoices;
  protected readonly subjectField = this.bloc.subjectField;
  protected readonly subjectLabel = this.bloc.subjectLabel;
  protected readonly linkedWorkflows = this.bloc.linkedWorkflows;
  protected readonly dimensionChoices = this.bloc.dimensionChoices;
  protected readonly dimension2Choices = this.bloc.dimension2Choices;
  protected readonly measureAggs = this.bloc.measureAggs;
  protected readonly sources = this.bloc.sources;
  protected readonly datesOk = this.bloc.datesOk;
  protected readonly older = this.bloc.older;
  protected readonly rules = this.bloc.rules;
  protected readonly rowWorkflows = this.bloc.rowWorkflows;
  protected readonly categories = this.bloc.categories;
  protected readonly attrs = this.bloc.attrs;

  protected readonly thresholdFields = computed(() => thresholdFields(this.form().kind));

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', tile: this.tile() });
  }

  /** Escape closes the form, unless it was pressed in the workflow picker, which closes itself. */
  protected escape(e: Event): void {
    if ((e.target as Element | null)?.closest?.('app-workflow-picker')) return;
    this.closed.emit();
  }

  /** The picker's choice: all, one or a set. */
  protected pickWorkflows(workflows: string[]): void {
    this.bloc.add({ type: 'workflowsPicked', workflows });
  }

  protected set<K extends keyof TileForm>(key: K, value: TileForm[K]): void {
    this.bloc.add({ type: 'fieldSet', key, value });
  }

  protected pickRange(range: string): void {
    this.bloc.add({ type: 'rangePicked', range, at: this.clock.at() });
  }

  protected useDays(from: string, to: string): void {
    this.bloc.add({ type: 'daysUsed', from, to });
  }

  /** An empty field takes the threshold off the tile. */
  protected setThreshold(key: keyof Thresholds, raw: string): void {
    const next = { ...this.form().thresholds };
    const n = Number(raw);
    if (raw.trim() === '' || !Number.isFinite(n)) delete next[key];
    else next[key] = n;
    this.set('thresholds', next);
  }

  protected setKind(kind: TileKind): void {
    this.bloc.add({ type: 'kindSet', kind });
  }

  protected setDimension2Workflow(workflow: string): void {
    this.bloc.add({ type: 'dimension2WorkflowSet', workflow });
  }

  protected setDimensionWorkflow(workflow: string): void {
    this.bloc.add({ type: 'dimensionWorkflowSet', workflow });
  }

  protected choiceText(
    list: readonly unknown[] | undefined,
    loading: boolean,
    what: string,
  ): string {
    // Rules are picked on their own; the others belong to the workflow picked above.
    if (what !== 'rules' && !this.form().workflow) return 'Pick a workflow first';
    if (loading) return 'Loading…';
    if (what === 'rules') return list?.length ? `Pick one of ${list.length}` : 'There are no rules';
    return list?.length ? `Pick one of ${list.length}` : `This workflow has no ${what}`;
  }

  /** The select's value is `<workflow>:<rule>`: a workflow id has no colon in it. */
  protected pickRule(value: string): void {
    const at = value.indexOf(':');
    if (at < 0) return;
    this.bloc.add({ type: 'rulePicked', workflow: value.slice(0, at), rule: value.slice(at + 1) });
  }

  protected add(): void {
    this.bloc.add({ type: 'addPressed' });
  }
}
