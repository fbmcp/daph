// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnChanges,
  input,
  output,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { Row } from '../data/models/records';
import { RowDrawerBloc } from './row-drawer.bloc';
import {
  AROUND_PAGE,
  formatOffset,
  MAX_COUNTED,
  RelatedBy,
  relatedKey,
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
  providers: [RowDrawerBloc],
  imports: [RouterLink],
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <aside class="drawer" role="dialog" aria-modal="true" aria-label="Row">
      <header>
        <h2>
          @if (row.hasValue() && row.value().rule) {
            {{ bloc.ruleTitle() }}
          } @else {
            {{ rowName(row.hasValue() ? row.value().workflow : undefined) }}
          }
          @if (!given()) {
            &ngsp;<span class="mono faint">#{{ rowId() }}</span>
          }
        </h2>
        <div class="head-actions">
          @if (traceLink(); as tl) {
            <a class="btn ghost small" [routerLink]="tl">View trace →</a>
          }
          @if (canOpenIncident() && row.hasValue() && !given()) {
            <button type="button" class="btn ghost small" (click)="openIncident.emit(row.value())">
              + Incident
            </button>
          }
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
        </div>
      </header>

      @if (row.error()) {
        <div class="error-box">This row could not be loaded.</div>
      } @else if (row.hasValue()) {
        @let r = row.value();
        @if (r.rule) {
          @let s = ruleSummary(r);
          <div class="outcome">
            <span class="lvl" [attr.data-kind]="s.kind">{{ s.label || 'unknown' }}</span>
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
          @if (!r.rule) {
            <dt>Workflow</dt>
            <dd>
              <span class="mono">{{ r.workflow }}</span>&ngsp;
              <span class="faint"
                >rev <span class="data">{{ r.workflowRevision ?? '—' }}</span></span
              >
            </dd>
          }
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
                    (click)="bloc.add({ type: 'windowPicked', window: w.id })"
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
      font-family: var(--ub-font);
      font-size: var(--fs-xs);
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
      font-size: var(--fs-sm);
      font-weight: var(--fw-medium);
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
      font-size: var(--fs-xs);
    }
    .tag {
      margin-left: 6px;
      padding: 0 6px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
      font-size: var(--fs-2xs);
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
      border-radius: var(--r-pill);
      border: 1px solid var(--line-strong);
      font-family: var(--ub-mono);
      font-size: var(--fs-2xs);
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
      font-weight: var(--fw-strong);
    }
    .step-head {
      display: flex;
      align-items: baseline;
      gap: 8px;
      flex-wrap: wrap;
    }
    .step-name {
      font-weight: var(--fw-medium);
    }
    .mode {
      font-size: var(--fs-2xs);
      color: var(--fg-3);
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      padding: 0 6px;
    }
    .when {
      margin-left: auto;
      font-size: var(--fs-xs);
    }
    .raw.small {
      margin-top: 6px;
      padding: 6px 10px;
      font-size: var(--fs-xs);
    }
    .where {
      display: block;
      margin-top: 4px;
      font-size: var(--fs-xs);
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
      font-size: var(--fs-xs);
    }
    .rel-list {
      list-style: none;
      margin: 0;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      max-height: 360px;
      overflow: auto;
      font-size: var(--fs-xs);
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
      font-weight: var(--fw-strong);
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
    .head-actions {
      display: flex;
      align-items: center;
      gap: 6px;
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
export class RowDrawer implements OnChanges {
  readonly rowId = input<string>('');
  /** What a source is called in the row's workflow, e.g. "Site". */
  readonly sourceLabel = input('Source');
  /** The row itself: nothing is loaded, and the terminal is not a link (there is no stored data to narrow). */
  readonly given = input<Row>();
  readonly canOpenIncident = input(false);
  readonly closed = output<void>();
  readonly showTerminal = output<string>();
  /** A related line was clicked: open it in the drawer instead. */
  readonly openRow = output<string>();
  readonly openIncident = output<Row>();

  protected readonly bloc = inject(RowDrawerBloc);
  private readonly router = inject(Router, { optional: true });
  protected readonly row = this.bloc.row;
  protected readonly traceLink = computed<string[] | null>(() => {
    if (!this.row.hasValue() || this.given()) return null;
    const attrs = (this.row.value().attrs ?? {}) as Record<string, unknown>;
    const raw = attrs['trace_id'] ?? attrs['traceId'] ?? attrs['trace.id'];
    if (typeof raw !== 'string' || !raw.trim()) return null;
    const match = /^\/w\/([^/?#]+)/.exec(this.router?.url ?? '');
    const ws = match?.[1] ?? 'monitoring';
    return ['/w', ws, 'traces', raw.trim()];
  });
  protected readonly related = this.bloc.related;
  protected readonly relatedBy = this.bloc.relatedBy;
  protected readonly relatedChoices = this.bloc.relatedChoices;
  protected readonly window = this.bloc.window;
  protected readonly String = String;
  protected readonly windows = WINDOWS;
  protected readonly aroundPage = AROUND_PAGE;
  protected readonly maxCounted = MAX_COUNTED;
  protected readonly relatedKey = relatedKey;

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', rowId: this.rowId(), given: this.given() });
  }

  protected rowName(workflow: string | null | undefined): string {
    return this.bloc.rowName(workflow);
  }

  protected pickRelated(key: string): void {
    this.bloc.add({ type: 'relatedPicked', key });
  }

  protected offset(ms: number | null): string {
    return formatOffset(ms);
  }

  protected timeline(): TimelineStep[] {
    if (!this.row.hasValue()) return [];
    return ruleTimeline(this.row.value(), this.bloc.ruleDto.value());
  }

  protected ruleSummary(r: Row) {
    return summarizeRuleRow(r, this.bloc.ruleDto.value());
  }

  protected dur(ms: number): string {
    return formatDuration(ms);
  }

  protected entries(r: Row): Entry[] {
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
