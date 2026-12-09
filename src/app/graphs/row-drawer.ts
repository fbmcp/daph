// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  signal,
} from '@angular/core';
import { RowDto } from '../api/generated/models';
import { DataService } from '../core/data';
import { datasetOf } from '../core/dataset';
import { RouterLink } from '@angular/router';
import {
  AROUND_PAGE,
  aroundWindows,
  formatOffset,
  lastPages,
  linkableAttrs,
  MAX_COUNTED,
  mergeAround,
  RelatedBy,
  relatedKey,
  rowMs,
  WindowId,
  WINDOWS,
} from './correlate';
import { formatDuration, ruleTimeline, summarizeRuleRow, TimelineStep } from './rules';

/**
 * One row in full. The bottom of the drill-down. A rule row also shows its instance's steps as a timeline.
 * With `given` it shows that row (the sandbox's, which were never stored) instead of loading `rowId`.
 */
@Component({
  selector: 'app-row-drawer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  imports: [RouterLink],
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <aside class="drawer" role="dialog" aria-modal="true" aria-label="Row">
      <header>
        <h2>
          @if (row.hasValue() && row.value().rule) {
            Flow of <span class="mono">{{ row.value().rule }}</span>
          } @else {
            {{ rowName(row.hasValue() ? row.value().workflow : undefined) }}
          }
          @if (!given()) {
            &ngsp;<span class="mono faint">#{{ rowId() }}</span>
          }
        </h2>
        <button class="btn ghost icon" aria-label="Close" (click)="closed.emit()">
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </header>

      @if (row.error()) {
        <div class="error-box">This row could not be loaded.</div>
      } @else if (row.hasValue()) {
        @let r = row.value();
        @if (r.rule) {
          @let s = ruleSummary(r);
          <div class="outcome">
            <span class="lvl" [attr.data-kind]="s.kind">{{ s.outcome || 'unknown' }}</span>
            <span class="mono">{{ s.duration }}</span>
            @if (s.failedStep) {
              <span class="faint"
                >failed at <b class="mono">{{ s.failedStep }}</b></span
              >
            }
          </div>
          <ol class="timeline" aria-label="Steps">
            @for (step of timeline(); track step.name) {
              <li [class.failed]="step.failed" [class.missing]="step.ms === null">
                <span class="mark" aria-hidden="true"></span>
                <div class="step-head">
                  <span class="mono step-name">{{ step.name }}</span>
                  @if (step.mode !== 'required') {
                    <span class="mode">{{ step.mode }}</span>
                  }
                  <span class="mono faint when">
                    @if (step.ms === null) {
                      not seen
                    } @else {
                      +{{ dur(step.ms) }}
                      @if (step.gap !== null && step.gap !== step.ms) {
                        <span>(gap {{ dur(step.gap) }})</span>
                      }
                    }
                  </span>
                </div>
                @if (step.raw) {
                  <pre class="raw mono small">{{ step.raw }}</pre>
                }
                @if (step.file) {
                  <span class="mono faint where">{{ step.file }}:{{ step.line }}</span>
                }
              </li>
            }
          </ol>
          <h3>First line</h3>
        }
        <pre class="raw mono">{{ r.raw }}</pre>
        @if (r.masked.includes('raw')) {
          <p class="faint masked-note">
            The whole line is hidden: it holds a personal value too short to hide on its own.
          </p>
        } @else if (r.masked.length) {
          <p class="faint masked-note">Personal fields are hidden (•••).</p>
        }

        <dl class="facts">
          <dt>Time</dt>
          <dd class="mono">{{ r.ts ?? '—' }}</dd>
          <dt>{{ sourceLabel() }}</dt>
          <dd>
            @if (r.terminal && given()) {
              <span class="mono">{{ r.terminal }}</span>
            } @else if (r.terminal) {
              <button class="link mono" (click)="showTerminal.emit(r.terminal); closed.emit()">
                {{ r.terminal }}
              </button>
            } @else {
              —
            }
          </dd>
          <dt>Workflow</dt>
          <dd>
            <span class="mono">{{ r.workflow }}</span>&ngsp;
            <span class="faint"
              >rev <span class="data">{{ r.workflowRevision ?? '—' }}</span></span
            >
          </dd>
          <dt>Archive</dt>
          <dd class="mono wrap">{{ r.archive }}</dd>
          <dt>File</dt>
          <dd class="mono wrap">{{ r.file }}:{{ r.line }}</dd>
          <dt>Agent</dt>
          <dd class="mono">{{ r.instance }}</dd>
          <dt>Run</dt>
          <dd class="mono wrap">{{ r.runId }}</dd>
        </dl>

        <h3>Attributes</h3>
        <dl class="facts">
          @for (a of entries(r); track a.name) {
            <dt class="mono">{{ a.name }}</dt>
            <dd class="mono wrap">
              {{ a.value }}
              @if (subjectOf(r.workflow); as s) {
                @if (s.field === a.name && a.value) {
                  <a
                    class="subject-link"
                    routerLink="/subject"
                    [queryParams]="{ field: s.field, id: a.value }"
                    [title]="'This ' + s.label.toLowerCase() + ' in every linked workflow'"
                    >Open {{ s.label.toLowerCase() }} ›</a
                  >
                }
              }
              @if (r.masked.includes(a.name)) {
                <span class="tag" title="A personal field: only admins see its value"
                  >personal</span
                >
              }
            </dd>
          }
        </dl>

        @if (relatedChoices().length) {
          <section class="related" aria-label="Related lines">
            <h3>Related lines in all workflows</h3>
            <div class="related-bar">
              <select
                class="input"
                aria-label="Related by"
                [value]="relatedBy() ? relatedKey(relatedBy()!) : ''"
                (change)="pickRelated($any($event.target).value)"
              >
                @for (c of relatedChoices(); track c.key) {
                  <option [value]="c.key">{{ c.label }}</option>
                }
              </select>
              <div class="seg" role="radiogroup" aria-label="Window">
                @for (w of windows; track w.id) {
                  <button
                    role="radio"
                    [class.on]="window() === w.id"
                    [attr.aria-checked]="window() === w.id"
                    (click)="window.set(w.id)"
                  >
                    {{ w.label }}
                  </button>
                }
              </div>
            </div>
            @if (related.error()) {
              <div class="error-box">The related lines could not be loaded.</div>
            } @else if (related.hasValue()) {
              @let rel = related.value();
              <p class="faint rel-note">
                {{ rel.lines.length - 1 }} other
                {{ rel.lines.length === 2 ? 'line' : 'lines' }} from {{ rel.workflows }}
                {{ rel.workflows === 1 ? 'workflow' : 'workflows' }}
                @if (rel.more) {
                  · the {{ aroundPage }} nearest on each side of
                  {{ rel.total >= maxCounted ? 'over ' + maxCounted : rel.total }}
                }
                @if (rel.capped) {
                  · too many after this line to list: pick a shorter window
                }
              </p>
              <ol class="rel-list">
                @for (l of rel.lines; track l.row.id) {
                  <li [class.anchor]="l.anchor" [class.other-wf]="l.row.workflow !== r.workflow">
                    @if (l.anchor) {
                      <span class="mono off">this line</span>
                      <span class="mono wf">{{ l.row.workflow }}</span>
                      <span class="mono raw-1" [title]="l.row.raw">{{ l.row.raw }}</span>
                    } @else {
                      <button class="rel-row" (click)="openRow.emit(String(l.row.id))">
                        <span class="mono off">{{ offset(l.offsetMs) }}</span>
                        <span class="mono wf">{{ l.row.workflow }}</span>
                        <span class="mono raw-1" [title]="l.row.raw">{{ l.row.raw }}</span>
                      </button>
                    }
                  </li>
                }
              </ol>
            } @else {
              <div class="skeleton" style="height: 120px"></div>
            }
          </section>
        }
      } @else {
        <div class="skeleton" style="height: 80px"></div>
        <div class="skeleton" style="height: 220px; margin-top: 16px"></div>
      }
    </aside>
  `,
  styles: `
    .subject-link {
      margin-left: 8px;
      font-family: var(--font-sans, inherit);
      font-size: 12px;
    }
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 20;
      background: rgb(0 0 0 / 0.18);
      animation: fade var(--t-med) var(--ease);
    }
    .drawer {
      position: fixed;
      z-index: 21;
      top: 0;
      right: 0;
      bottom: 0;
      width: min(520px, 100vw);
      overflow: auto;
      padding: 20px 24px 40px;
      background: var(--surface);
      border-left: 1px solid var(--line);
      box-shadow: var(--shadow-pop);
      animation: slide var(--t-med) var(--ease);
    }
    @keyframes slide {
      from {
        transform: translateX(24px);
        opacity: 0;
      }
    }
    @keyframes fade {
      from {
        opacity: 0;
      }
    }
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 16px;
    }
    .icon {
      width: 32px;
      padding: 0;
      justify-content: center;
    }
    h3 {
      margin: 24px 0 8px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--fg-2);
    }
    .raw {
      margin: 0;
      padding: 12px 14px;
      white-space: pre-wrap;
      word-break: break-word;
      background: var(--bg);
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      line-height: 1.6;
    }
    .masked-note {
      margin: 6px 0 0;
      font-size: var(--fs-small);
    }
    .tag {
      margin-left: 6px;
      padding: 0 6px;
      border-radius: 999px;
      border: 1px solid var(--line);
      font-size: 11px;
      color: var(--fg-3);
    }
    .facts {
      display: grid;
      grid-template-columns: 110px minmax(0, 1fr);
      gap: 6px 12px;
      margin: 16px 0 0;
    }
    dt {
      color: var(--fg-2);
    }
    dd {
      margin: 0;
    }
    .wrap {
      word-break: break-all;
    }
    .outcome {
      display: flex;
      align-items: center;
      gap: 12px;
      margin-bottom: 16px;
    }
    .lvl {
      display: inline-flex;
      align-items: center;
      height: 22px;
      padding: 0 8px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      font-family: var(--ub-mono);
      font-size: 11px;
      color: var(--fg-2);
    }
    .lvl[data-kind='error'] {
      border-color: color-mix(in srgb, var(--danger) 35%, transparent);
      background: color-mix(in srgb, var(--danger) 8%, transparent);
      color: var(--danger);
    }
    .lvl[data-kind='warn'] {
      border-color: color-mix(in srgb, var(--warn) 45%, transparent);
      background: color-mix(in srgb, var(--warn) 10%, transparent);
      color: var(--warn);
    }
    .lvl[data-kind='info'] {
      border-color: color-mix(in srgb, var(--ok) 40%, transparent);
      background: color-mix(in srgb, var(--ok) 8%, transparent);
      color: var(--ok);
    }
    .timeline {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .timeline li {
      position: relative;
      padding: 0 0 14px 22px;
      border-left: 1px solid var(--line-strong);
      margin-left: 5px;
    }
    .timeline li:last-child {
      border-left-color: transparent;
    }
    .mark {
      position: absolute;
      left: -6px;
      top: 2px;
      width: 11px;
      height: 11px;
      border-radius: 50%;
      background: var(--surface);
      border: 2px solid var(--fg-2);
    }
    .timeline li.missing .mark {
      border-style: dashed;
      border-color: var(--fg-3);
    }
    .timeline li.missing .step-name {
      color: var(--fg-3);
    }
    .timeline li.failed .mark {
      border-color: var(--danger);
      background: var(--danger);
    }
    .timeline li.failed .step-name {
      color: var(--danger);
      font-weight: 600;
    }
    .step-head {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }
    .step-name {
      font-weight: 500;
    }
    .mode {
      font-size: 11px;
      color: var(--fg-3);
      border: 1px solid var(--line);
      border-radius: 999px;
      padding: 0 6px;
    }
    .when {
      margin-left: auto;
      font-size: 12px;
    }
    .raw.small {
      margin-top: 6px;
      padding: 6px 10px;
      font-size: 11.5px;
    }
    .where {
      display: block;
      margin-top: 4px;
      font-size: 11.5px;
      word-break: break-all;
    }
    .related-bar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px;
    }
    .related-bar select {
      max-width: 100%;
      min-width: 0;
      flex: 1 1 180px;
    }
    .rel-note {
      margin: 10px 0 6px;
      font-size: 12px;
    }
    .rel-list {
      list-style: none;
      margin: 0;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      max-height: 360px;
      overflow: auto;
      font-size: 11.5px;
    }
    .rel-list li {
      border-bottom: 1px solid var(--line);
    }
    .rel-list li:last-child {
      border-bottom: 0;
    }
    .rel-list li.anchor {
      display: grid;
      background: color-mix(in srgb, var(--fg) 6%, transparent);
      font-weight: 600;
    }
    .rel-row,
    .rel-list li.anchor {
      grid-template-columns: 84px 110px minmax(0, 1fr);
      gap: 8px;
      align-items: baseline;
      padding: 5px 10px;
    }
    .rel-row {
      display: grid;
      width: 100%;
      border: 0;
      background: none;
      text-align: left;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    .rel-row:hover {
      background: color-mix(in srgb, var(--fg) 4%, transparent);
    }
    .off {
      color: var(--fg-2);
      white-space: nowrap;
    }
    .wf {
      color: var(--fg-3);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    li.other-wf .wf {
      color: var(--fg);
    }
    .raw-1 {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .link {
      border: 0;
      padding: 0;
      background: none;
      text-decoration: underline;
      text-underline-offset: 3px;
      cursor: pointer;
    }
  `,
})
export class RowDrawer {
  readonly rowId = input<string>('');
  /** What a source is called in the row's workflow, e.g. "School". */
  readonly sourceLabel = input('Source');
  /** The row itself: nothing is loaded, and the terminal is not a link (there is no stored data to narrow). */
  readonly given = input<RowDto>();
  readonly closed = output<void>();
  readonly showTerminal = output<string>();
  /** A related line was clicked: open it in the drawer instead. */
  readonly openRow = output<string>();

  private readonly data = inject(DataService);
  private readonly workflows = resource({ loader: () => this.data.workflows() });
  /** What a row of this workflow is called, capitalised: "Grade", else "Log line". */
  protected rowName(workflow: string | null | undefined): string {
    const w = (this.workflows.value() ?? []).find((x) => x.id === workflow);
    const one = w ? datasetOf(w).labels?.one : undefined;
    const name = one ?? 'log line';
    return name.charAt(0).toUpperCase() + name.slice(1);
  }
  /** The subject of a workflow's rows (`dataset.subject`), to link its field to the subject page. */
  protected subjectOf(workflow: string | null | undefined) {
    const w = (this.workflows.value() ?? []).find((x) => x.id === workflow);
    return w ? datasetOf(w).subject : undefined;
  }
  protected readonly row = resource({
    params: () => ({ id: this.rowId(), given: this.given() }),
    loader: ({ params }) =>
      params.given ? Promise.resolve(params.given) : this.data.row(params.id),
  });

  /** The config of a rule row's rule, for its step order and modes (the row's attributes alone otherwise). */
  private readonly ruleDto = resource({
    params: () =>
      this.row.hasValue() && this.row.value().rule && !this.given() ? this.row.value() : undefined,
    loader: async ({ params: r }) =>
      (await this.data.rules(r.workflow)).find((x) => x.name === r.rule),
  });

  protected readonly String = String;
  protected readonly windows = WINDOWS;
  protected readonly aroundPage = AROUND_PAGE;
  protected readonly maxCounted = MAX_COUNTED;
  protected readonly relatedKey = relatedKey;
  protected readonly window = signal<WindowId>('5m');

  /** The ways this line links to others: its source, and each attribute that can name the same thing elsewhere. */
  protected readonly relatedChoices = computed(() => {
    if (this.given() || !this.row.hasValue()) return [];
    const r = this.row.value();
    if (Number.isNaN(rowMs(r))) return []; // No time: no window around it.
    const out: { key: string; label: string; by: RelatedBy }[] = [];
    if (r.terminal) {
      const by: RelatedBy = { kind: 'source', terminal: r.terminal };
      out.push({ key: relatedKey(by), label: `Same source (${r.terminal})`, by });
    }
    // A flow's attributes (outcome, failed step) belong to its rule: they name nothing in other workflows.
    // Masked values are not the real ones: they would match nothing, and filtering on them is refused.
    for (const a of r.rule ? [] : linkableAttrs(r).filter((x) => !r.masked.includes(x.name))) {
      const by: RelatedBy = { kind: 'attr', name: a.name, value: a.value };
      out.push({ key: relatedKey(by), label: `Same ${a.name}: ${a.value}`, by });
    }
    return out;
  });

  /** The choice in use. A new line keeps it when it has the same attribute, else uses the source. */
  protected readonly relatedBy = linkedSignal<{ key: string; by: RelatedBy }[], RelatedBy | null>({
    source: this.relatedChoices,
    computation: (list, prev) =>
      (prev?.value && list.find((c) => c.key === relatedKey(prev.value!))?.by) ??
      list[0]?.by ??
      null,
  });

  protected pickRelated(key: string): void {
    const c = this.relatedChoices().find((x) => x.key === key);
    if (c) this.relatedBy.set(c.by);
  }

  /** The lines of every workflow near this one in time, on its source or with its attribute value. */
  protected readonly related = resource({
    params: () => {
      const by = this.relatedBy();
      if (!by || !this.row.hasValue() || this.given()) return undefined;
      const seconds = WINDOWS.find((w) => w.id === this.window())!.seconds;
      return { row: this.row.value(), by, seconds };
    },
    loader: async ({ params: { row, by, seconds } }) => {
      const w = aroundWindows(rowMs(row), seconds);
      const filter =
        by.kind === 'source'
          ? { Terminal: by.terminal }
          : { Attrs: JSON.stringify({ [by.name]: by.value }) };
      const ask = (win: { From: string; To: string }, page: number) =>
        this.data.rows({ ...filter, ...win, Page: page, PageSize: AROUND_PAGE });
      const [before, afterFirst] = await Promise.all([ask(w.before, 1), ask(w.after, 1)]);
      const afterTotal = Number(afterFirst.total);
      // Newest first: the lines right after this one are on the last pages. A capped total has no last page.
      const capped = afterTotal >= MAX_COUNTED;
      let after = afterFirst.items;
      if (capped) after = [];
      else {
        const pages = lastPages(afterTotal, AROUND_PAGE);
        if (pages[0] !== 1)
          after = (await Promise.all(pages.map((p) => ask(w.after, p)))).flatMap((x) => x.items);
      }
      const lines = mergeAround(row, before.items, after);
      const total = Number(before.total) + afterTotal;
      return {
        lines,
        total,
        capped,
        more: Number(before.total) > AROUND_PAGE || afterTotal > AROUND_PAGE,
        workflows: new Set(lines.map((l) => l.row.workflow)).size,
      };
    },
  });

  protected offset(ms: number | null): string {
    return formatOffset(ms);
  }

  protected timeline(): TimelineStep[] {
    if (!this.row.hasValue()) return [];
    return ruleTimeline(this.row.value(), this.ruleDto.value());
  }

  protected ruleSummary(r: RowDto) {
    return summarizeRuleRow(r, this.ruleDto.value());
  }

  protected dur(ms: number): string {
    return formatDuration(ms);
  }

  protected entries(r: RowDto): Entry[] {
    return Object.entries(r.attrs as Record<string, unknown>).map(([name, v]) => entry(name, v));
  }
}

interface Entry {
  name: string;
  value: string;
}

function entry(name: string, v: unknown): Entry {
  return { name, value: typeof v === 'string' ? v : JSON.stringify(v) };
}
