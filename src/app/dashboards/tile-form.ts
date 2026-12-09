// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnInit,
  output,
  resource,
  signal,
} from '@angular/core';
import { Api } from '../api/generated/api';
import { checkTile, getRowAttrs } from '../api/generated/functions';
import { DashboardTile, TileKind } from '../api/generated/models';
import { DataService } from '../core/data';
import { datasetOf } from '../core/dataset';
import { dimensionOptions, measureOptions } from '../graphs/measures';
import { DataClock } from '../core/data-clock';
import { newestDataEnd } from '../graphs/view';
import {
  CUSTOM_RANGE,
  customDays,
  customDaysLabel,
  customRange,
  defaultLimit,
  EVERY_ROW_RANGE,
  measureAggChoices,
  formLimited,
  formReady,
  formSpec,
  formPicked,
  formSplit,
  LIMITS,
  MAX_DAYS,
  newTileId,
  olderData,
  pickedFields,
  specToForm,
  splitChoices,
  TILE_GROUPS,
  TILE_KINDS,
  TILE_RANGES,
  TileForm,
  takesWorkflowSet,
} from './spec';
import { WorkflowPicker } from '../ui/workflow-picker';
import { TileCard } from './tile';
import { CHART_NAMES, chartsOfSpec, defaultWidth, isStatus, resolveRange } from './tile-data';

const DAY = 86_400_000;

/** The values a grid or a linked workflow's groups can take: over subjects. */
const JOIN_AGGS = ['avg', 'median', 'min', 'max', 'n'];

/**
 * "Add tile": builds a tile from plain choices, without the assistant (docs/features/dashboards.md).
 * The preview reads real data as the user picks; fbmcp-c checks the tile before it is added.
 */
@Component({
  selector: 'app-tile-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
        } @else if (hasWorkflow()) {
          <label class="field">
            <span>Workflow</span>
            <select class="input" (change)="set('workflow', $any($event.target).value)">
              @if (!needs()) {
                <option value="" [selected]="!form().workflow">All workflows</option>
              } @else {
                <option value="" disabled [selected]="!form().workflow">Pick a workflow</option>
              }
              @for (w of workflows.value() ?? []; track w.id) {
                <option [value]="w.id" [selected]="form().workflow === w.id">{{ w.id }}</option>
              }
            </select>
          </label>
        }

        @if (needs() === 'rule') {
          <label class="field">
            <span>Rule</span>
            <select
              class="input"
              [disabled]="!form().workflow"
              (change)="set('rule', $any($event.target).value)"
            >
              <option value="" disabled [selected]="!form().rule">
                {{ choiceText(rules.value(), rules.isLoading(), 'rules') }}
              </option>
              @for (r of rules.value() ?? []; track r) {
                <option [value]="r" [selected]="form().rule === r">{{ r }}</option>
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

        <label class="field">
          <span>Title</span>
          <input
            class="input"
            maxlength="80"
            [placeholder]="spec().title"
            [value]="title()"
            (input)="title.set($any($event.target).value)"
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
      font-size: 17px;
      font-weight: 500;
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
      font-size: 12px;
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
      font-size: 13px;
      cursor: pointer;
    }
    textarea {
      resize: vertical;
      font: inherit;
    }
    .hint {
      margin: 0;
      font-size: 12.5px;
    }
    .kind-hint {
      font-size: 12px;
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
      font-size: 13px;
    }
    .preview {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }
    .label {
      font-size: 12px;
    }
    .empty {
      display: grid;
      place-items: center;
      min-height: 220px;
      margin: 0;
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
      font-size: 13px;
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
export class TileFormDialog implements OnInit {
  /** A tile to change; unset adds a new one. */
  readonly tile = input<DashboardTile | null>(null);
  /** The checked tile, ready to add (or, when editing, to put in place of the old one, with its id). */
  readonly added = output<DashboardTile>();
  readonly closed = output<void>();

  private readonly data = inject(DataService);
  private readonly clock = inject(DataClock);
  private readonly api = inject(Api);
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

  protected readonly form = signal<TileForm>({
    kind: 'total',
    workflow: '',
    terminal: '',
    rule: '',
    category: '',
    attr: '',
    agg: 'avg',
    range: 'last_7d',
    compare: true,
    chart: '',
  });
  /** The user's own title; empty uses the one made from the choices. */
  protected readonly title = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly editing = computed(() => !!this.tile());
  protected readonly heading = computed(() => (this.editing() ? 'Edit tile' : 'Add a tile'));
  protected readonly kindHint = computed(
    () => TILE_KINDS.find((k) => k.kind === this.form().kind)?.hint ?? '',
  );
  protected readonly splits = computed(() => splitChoices(this.form().workflow));
  protected readonly split = computed(() => formSplit(this.form()));
  protected readonly limited = computed(() => formLimited(this.form()));
  protected readonly shownLimit = computed(
    () => this.form().limit || defaultLimit(this.form().kind),
  );
  protected readonly limitLabel = computed(() => {
    switch (this.form().kind) {
      case 'terminals':
        return 'How many sources';
      case 'categories':
        return 'How many values';
      case 'workflows':
        return 'How many workflows';
      case 'measures':
        return 'How many groups';
      default:
        return 'At most lines';
    }
  });
  /** The picked days as text, so the closed select says which range it is. */
  protected readonly customLabel = computed(() =>
    customDaysLabel(this.form().from, this.form().to),
  );

  protected readonly needs = computed(
    () => TILE_KINDS.find((k) => k.kind === this.form().kind)?.needs,
  );
  protected readonly ready = computed(() => formReady(this.form()));
  /** Status tiles (attention, runs, agents, note) have no time, terminal or chart. */
  protected readonly status = computed(() => isStatus(this.form().kind));
  /** Agents and notes belong to no workflow. */
  protected readonly hasWorkflow = computed(() => !['agents', 'note'].includes(this.form().kind));
  /** Kinds whose numbers add up across workflows take a set; a rule, category or number takes one. */
  protected readonly takesSet = computed(() => takesWorkflowSet(this.form().kind));
  protected readonly picked = computed(() => formPicked(this.form()));
  protected readonly workflowIds = computed(() => (this.workflows.value() ?? []).map((w) => w.id));
  protected readonly comparable = computed(
    () => this.form().kind === 'total' || this.form().kind === 'terminals',
  );
  protected readonly charts = computed(() => chartsOfSpec(this.spec()));
  protected readonly spec = computed(() => formSpec(this.form()));
  protected readonly missing = computed(() => {
    if (this.form().kind === 'note') return 'Write the note';
    if (!this.form().workflow) return 'Pick a workflow';
    if (this.needs() === 'measure') return 'Pick a value and a group';
    const n = this.needs();
    return n === 'rule' ? 'Pick a rule' : n === 'category' ? 'Pick a category' : 'Pick a number';
  });
  protected readonly preview = computed<DashboardTile | null>(() => {
    if (!this.ready()) return null;
    const spec = { ...this.spec(), title: this.title().trim() || this.spec().title };
    return { id: 'preview', spec, width: defaultWidth(spec) };
  });
  /** Redraws the preview when the data it asks for changes, not when only the title does. */
  protected readonly key = computed(() => JSON.stringify({ ...this.spec(), title: '' }));

  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  private readonly datasetOfPicked = computed(() =>
    datasetOf(this.workflows.value()?.find((w) => w.id === this.form().workflow)),
  );
  /** The picked workflow's measure fields. */
  protected readonly measureChoices = computed(() => measureOptions(this.datasetOfPicked()));
  protected readonly subjectField = computed(() => this.datasetOfPicked().subject?.field ?? '');
  protected readonly subjectLabel = computed(
    () => this.datasetOfPicked().subject?.label ?? 'subject',
  );
  /** Other workflows whose rows are about the same subjects (the same subject field): they can give the group. */
  protected readonly linkedWorkflows = computed(() => {
    const field = this.subjectField();
    if (!field || !this.form().workflow) return [] as string[];
    return (this.workflows.value() ?? [])
      .filter((w) => w.id !== this.form().workflow && datasetOf(w).subject?.field === field)
      .map((w) => w.id)
      .sort();
  });
  /** The fields to group by: this workflow's (with "All rows" and its source), or the linked workflow's dimensions. */
  protected readonly dimensionChoices = computed(() => {
    const other = this.form().dimensionWorkflow;
    if (!other) {
      const own = this.datasetOfPicked();
      return dimensionOptions(own, own.sourceLabel ?? 'Source');
    }
    const d = datasetOf(this.workflows.value()?.find((w) => w.id === other));
    return [
      { value: '', label: 'Pick a field' },
      ...dimensionOptions(d, d.sourceLabel ?? 'Source').filter(
        (o) => o.value && o.value !== '@source' && o.value !== d.subject?.field,
      ),
    ];
  });
  /** The fields for the grid's columns: the picked workflow's dimensions, or the linked workflow's. */
  protected readonly dimension2Choices = computed(() => {
    const f = this.form();
    const other = f.dimension2Workflow;
    const d = datasetOf(this.workflows.value()?.find((w) => w.id === (other || f.workflow)));
    return [
      { value: '', label: 'Nothing: one factor' },
      ...dimensionOptions(d, d.sourceLabel ?? 'Source')
        .filter((o) => o.value && o.value !== '@source')
        // The first factor is already the grid's rows.
        .filter(
          (o) =>
            o.value !== f.dimension ||
            (other || f.workflow) !== (f.dimensionWorkflow || f.workflow),
        ),
    ];
  });
  protected readonly measureAggs = computed(() =>
    measureAggChoices(!!this.form().dimensionWorkflow || !!this.form().dimension2),
  );
  /** The sources (terminals) of the picked workflow, most events first, over the 30 days up to its newest data. */
  protected readonly sources = resource({
    params: () => ({
      wfs: this.takesSet() ? this.picked() : formPicked({ workflow: this.form().workflow }),
      end: this.newest.value(),
    }),
    loader: async ({ params }) => {
      const end = Math.min(Date.now(), (params.end ?? Infinity) * 1000);
      // One workflow at a time for a set: older fbmcp-c reads `Workflow=a,b` on summaries as one id.
      const rows = await this.data.totalsOf(
        {
          From: new Date(end - 30 * DAY).toISOString(),
          To: new Date(end).toISOString(),
          By: 'terminal',
          PageSize: 1000,
        },
        params.wfs,
      );
      return rows
        .filter((r) => r.terminal)
        .sort((a, b) => Number(b.matched) - Number(a.matched))
        .map((r) => r.terminal!);
    },
  });
  /** Where the newest data of the picked workflow (or of all) ends: old logs can be months old. */
  private readonly newest = resource({
    params: () => ({ wf: this.form().workflow }),
    loader: ({ params }) => newestDataEnd(this.data, params.wf),
  });
  protected readonly datesOk = computed(() => !!customRange(this.form().from, this.form().to));
  /** When the picked time has no data at all, the days that have some, so old data can be reached. */
  protected readonly older = computed(() => {
    const end = this.newest.value();
    if (
      end === undefined ||
      this.form().range === CUSTOM_RANGE ||
      this.form().range === EVERY_ROW_RANGE
    )
      return null;
    const from = resolveRange({ range: this.form().range }, this.clock.at()).from;
    return olderData(end, from, 7);
  });
  protected readonly rules = resource({
    params: () => (this.needs() === 'rule' && this.form().workflow) || undefined,
    loader: async ({ params }) =>
      [...new Set((await this.data.rules(params)).map((r) => r.name))].sort(),
  });
  protected readonly categories = resource({
    params: () =>
      this.needs() === 'category' && this.form().workflow
        ? { wf: this.form().workflow, end: this.newest.value() }
        : undefined,
    loader: async ({ params }) => {
      // The 90 days up to the newest data, so a workflow of old logs still lists its categories.
      const end = Math.min(Date.now(), (params.end ?? Infinity) * 1000);
      // A category keeps every value, so its names are read page by page (up to 5,000 values).
      const names = new Set<string>();
      for (let page = 1; page <= 10; page++) {
        const p = await this.data.categories({
          Workflow: params.wf,
          From: new Date(end - 90 * DAY).toISOString(),
          To: new Date(end).toISOString(),
          Page: page,
          PageSize: 500,
        });
        p.items.forEach((c) => names.add(c.name));
        if (page * 500 >= Number(p.total)) break;
      }
      return [...names].sort();
    },
  });
  protected readonly attrs = resource({
    params: () => (this.needs() === 'attr' && this.form().workflow) || undefined,
    loader: async ({ params }) =>
      (await this.api.invoke(getRowAttrs, { Workflow: params })).map((a) => a.attr).sort(),
  });

  ngOnInit(): void {
    const t = this.tile();
    if (!t) return;
    const f = specToForm(t.spec);
    this.form.set(f);
    // Keep the user's own title; one made from the choices follows them again.
    if (t.spec.title !== formSpec(f).title) this.title.set(t.spec.title);
  }

  /** Escape closes the form, unless it was pressed in the workflow picker, which closes itself. */
  protected escape(e: Event): void {
    if ((e.target as Element | null)?.closest?.('app-workflow-picker')) return;
    this.closed.emit();
  }

  /** The picker's choice: all, one or a set. */
  protected pickWorkflows(list: string[]): void {
    this.error.set(null);
    this.form.update((f) => ({ ...f, ...pickedFields(list), rule: '', category: '', attr: '' }));
  }

  protected set<K extends keyof TileForm>(key: K, value: TileForm[K]): void {
    this.error.set(null);
    this.form.update((f) => {
      const next = { ...f, [key]: value };
      // A rule, category or number belongs to one workflow; the single select replaces a set.
      if (key === 'workflow')
        Object.assign(next, { workflows: undefined, rule: '', category: '', attr: '' });
      // Each kind has its own default "how many".
      if (key === 'kind') Object.assign(next, { limit: 0 });
      // A workflow has its own fields; the chart choices depend on the value taken.
      if (key === 'workflow')
        Object.assign(next, {
          measure: '',
          dimension: '',
          dimensionWorkflow: '',
          dimension2: '',
          dimension2Workflow: '',
          chart: '',
        });
      if (key === 'measure' || key === 'measureAgg' || key === 'dimension2' || key === 'top')
        next.chart = '';
      // A grid and a top group are different views of the groups: one at a time.
      if (key === 'dimension2' && value) next.top = 0;
      // The grid's sum or percentile is not offered: it becomes the average.
      if (key === 'dimension2' && value && !JOIN_AGGS.includes(next.measureAgg ?? 'avg'))
        next.measureAgg = 'avg';
      // The second factor needs a first one; changing the first starts the second over.
      if (key === 'dimension') Object.assign(next, { dimension2: '', dimension2Workflow: '' });
      return next;
    });
  }

  protected pickRange(range: string): void {
    if (range === CUSTOM_RANGE && !this.form().from) {
      // Start from the days the form showed, so one changed day is enough.
      const r = resolveRange({ range: this.form().range }, this.clock.at());
      const d = customDays(
        new Date(r.from * 1000).toISOString(),
        new Date(r.to * 1000).toISOString(),
      );
      this.form.update((f) => ({ ...f, from: d.from, to: d.to }));
    }
    this.set('range', range);
  }

  /** Two UTC days, both included, as the tile's time. */
  protected useDays(from: string, to: string): void {
    this.form.update((f) => ({ ...f, range: CUSTOM_RANGE, from, to }));
  }

  protected setKind(kind: TileKind): void {
    // The chart names differ per kind, so a picked chart starts over. A measures tile reads every row unless told.
    this.set('kind', kind);
    this.set('chart', '');
    const r = this.form().range;
    if (kind === 'measures' && r !== CUSTOM_RANGE) this.set('range', EVERY_ROW_RANGE);
    else if (kind !== 'measures' && r === EVERY_ROW_RANGE) this.set('range', 'last_7d');
  }

  /** The grid's columns from another workflow's field, or this one's: the field starts over. */
  protected setDimension2Workflow(id: string): void {
    this.form.update((f) => ({ ...f, dimension2Workflow: id, dimension2: '', chart: '' }));
  }

  /** Group by another workflow's field, or this one's: the field and the chart start over. */
  protected setDimensionWorkflow(id: string): void {
    this.form.update((f) => ({
      ...f,
      dimensionWorkflow: id,
      dimension: '',
      dimension2: '',
      dimension2Workflow: '',
      chart: '',
      measureAgg:
        id && !['avg', 'median', 'min', 'max', 'n'].includes(f.measureAgg ?? '')
          ? 'avg'
          : f.measureAgg,
    }));
  }

  protected choiceText(list: string[] | undefined, loading: boolean, what: string): string {
    if (!this.form().workflow) return 'Pick a workflow first';
    if (loading) return 'Loading…';
    return list?.length ? `Pick one of ${list.length}` : `This workflow has no ${what}`;
  }

  protected async add(): Promise<void> {
    const tile = this.preview();
    if (!tile || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    try {
      const spec = await this.api.invoke(checkTile, { body: tile.spec });
      const old = this.tile();
      this.added.emit(
        old ? { ...old, spec } : { id: newTileId(), spec, width: defaultWidth(spec) },
      );
    } catch {
      this.error.set('fbmcp-c did not accept this tile. Check the choices and try again.');
    } finally {
      this.busy.set(false);
    }
  }
}
