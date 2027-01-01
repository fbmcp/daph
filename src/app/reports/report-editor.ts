// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { AssistService } from '../ai/assist';
import { PORTAL_CONFIG } from '../core/config';
import { Access } from '../core/access';
import { TileCard } from '../dashboards/tile';
import { TileFormDialog } from '../dashboards/tile-form';
import type { DashboardTile } from '../data/dashboard-types';
import type { ReportBlock, ReportBlockType, ReportKpi } from '../data/models/reports';
import { aiLine } from './automatic';
import { chartHeight, chartImage } from './chart-image';
import { cell } from './export-model';
import { chart } from './report-blocks';
import { iso } from '../dashboards/tile-data';
import { onPeriod, periodDates, periodDays, REPORT_RANGES, RewriteHow } from './report-draft';
import { ReportEditorBloc } from './report-editor.bloc';
import { ReportText } from './report-text';
import { snapshotTable } from './report-snapshot';

const ADD: { kind: ReportBlockType; label: string }[] = [
  { kind: 'heading', label: 'Heading' },
  { kind: 'text', label: 'Text' },
  { kind: 'chart', label: 'Chart' },
  { kind: 'kpis', label: 'Figures' },
  { kind: 'table', label: 'Table' },
  { kind: 'pageBreak', label: 'Page break' },
];

/** A report: blocks written by hand or by the assistant, frozen when final, exported as PDF or DOCX. */
@Component({
  selector: 'app-report-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReportEditorBloc],
  imports: [RouterLink, TileCard, TileFormDialog, ReportText],
  template: `
    <a class="back faint" routerLink="/reports">← Reports</a>
    @if (state().loadError; as e) {
      <div class="error-box">{{ e }}</div>
    } @else if (!report()) {
      <div class="skeleton" style="height: 420px"></div>
    } @else {
      @let r = report()!;
      <header class="head">
        <div class="title-wrap">
          @if (editable() && !final()) {
            <input
              class="title"
              aria-label="Report title"
              maxlength="120"
              [value]="r.title"
              (input)="bloc.add({ type: 'titleEdited', title: $any($event.target).value })"
            />
          } @else {
            <h1 class="title">{{ r.title }}</h1>
          }
          <p class="faint meta">
            @if (final()) {
              <span class="badge final">{{ r.automatic ? 'Automatic' : 'Final' }}</span> The numbers
              are frozen as they were on {{ r.finalizedAt?.slice(0, 10) }}.
            } @else {
              <span class="badge">Draft</span> Charts show the latest numbers.
            }
            @if (!r.mine && !r.automatic) {
              · By {{ r.ownerName }}
            }
            @if (state().saving) {
              · Saving…
            } @else if (state().dirty) {
              · Not saved yet
            } @else if (r.mine) {
              · Saved
            }
          </p>
        </div>
        <div class="actions">
          <button
            class="btn"
            [disabled]="busy()"
            (click)="bloc.add({ type: 'exportRequested', format: 'pdf' })"
          >
            {{ state().exporting === 'pdf' ? 'Making PDF…' : 'PDF' }}
          </button>
          <button
            class="btn"
            [disabled]="busy()"
            (click)="bloc.add({ type: 'exportRequested', format: 'docx' })"
          >
            {{ state().exporting === 'docx' ? 'Making Word file…' : 'Word' }}
          </button>
          @if (!r.mine) {
            <button
              class="btn"
              [disabled]="busy()"
              (click)="bloc.add({ type: 'copyRequested' })"
              title="A private draft of your own with the same content, to change"
            >
              {{ state().making === 'copy' ? 'Copying…' : 'Make a copy' }}
            </button>
          }
          @if (r.automatic && access.may('operations.manage')) {
            <button
              class="btn"
              [class.primary]="r.automatic.newerData"
              [disabled]="busy()"
              (click)="bloc.add({ type: 'againRequested' })"
              title="Reads the numbers of these days again and replaces this report for everyone"
            >
              {{ state().making === 'again' ? 'Making it…' : 'Make it again' }}
            </button>
          }
          @if (editable()) {
            @if (final()) {
              <button
                class="btn"
                [disabled]="busy()"
                (click)="bloc.add({ type: 'numbersRequested' })"
                title="Reads every chart again; text the assistant wrote is marked for a check"
              >
                {{ state().reading ? 'Reading…' : 'Update the numbers' }}
              </button>
              <button class="btn" [disabled]="busy()" (click)="bloc.add({ type: 'reopened' })">
                Edit again
              </button>
            } @else {
              <button
                class="btn primary"
                [disabled]="busy()"
                (click)="bloc.add({ type: 'finaliseRequested' })"
                title="Freezes every chart's numbers as they are now"
              >
                {{ state().reading ? 'Reading the numbers…' : 'Finalise' }}
              </button>
            }
          }
        </div>
      </header>

      @if (state().notice; as n) {
        <div class="error-box notice" role="alert">
          {{ n }}
          <button
            class="icon tiny"
            aria-label="Dismiss"
            (click)="bloc.add({ type: 'noticeDismissed' })"
          >
            ×
          </button>
        </div>
      }

      @if (r.automatic; as a) {
        @if (a.newerData) {
          <p class="auto-note warn" role="status">
            More data of these days arrived after this report was made, so its numbers are not
            complete.{{ access.may('operations.manage') ? '' : ' An operator can make it again.' }}
          </p>
        }
        @if (aiText(); as line) {
          <p class="auto-note faint" role="status">{{ line }}</p>
        }
      }

      <p class="faint period">
        Covers <strong>{{ dates() }}</strong> (UTC)
        @if (!custom() && !final()) {
          · the {{ rangeName() }} up to the newest data{{
            dataOlder() ? ' (' + newestDay() + ')' : ''
          }}
        }
        @if (outside(); as o) {
          · <span class="warn">No data in these days: the newest is from {{ o }}.</span>
        }
      </p>

      @if (editable() && !final()) {
        <div class="toolbar">
          <div class="seg small" role="radiogroup" aria-label="Period">
            @for (p of ranges; track p.id) {
              <button
                type="button"
                role="radio"
                [class.on]="r.range === p.id && !r.from"
                [attr.aria-checked]="r.range === p.id && !r.from"
                (click)="bloc.add({ type: 'periodPicked', range: p.id })"
              >
                {{ p.label }}
              </button>
            }
            <button
              type="button"
              role="radio"
              [class.on]="custom()"
              [attr.aria-checked]="custom()"
              (click)="pickDates(days().from, days().to)"
            >
              Custom dates
            </button>
          </div>
          @if (custom()) {
            <span class="dates">
              <input
                class="input mono"
                type="date"
                aria-label="First day (UTC)"
                [value]="days().from"
                (change)="pickDates($any($event.target).value, days().to)"
              />
              <span class="faint">–</span>
              <input
                class="input mono"
                type="date"
                aria-label="Last day (UTC)"
                [value]="days().to"
                (change)="pickDates(days().from, $any($event.target).value)"
              />
            </span>
          }
          @if (canShare) {
            <label class="faint vis">
              <input
                type="checkbox"
                [checked]="r.visibility === 'everyone'"
                (change)="
                  bloc.add({
                    type: 'visibilityPicked',
                    visibility: $any($event.target).checked ? 'everyone' : 'private',
                  })
                "
              />
              Everyone can read it
            </label>
          }
        </div>

        @if (ai()) {
          <section class="draft panel">
            @switch (state().draft.phase) {
              @case ('idle') {
                <div class="draft-row">
                  <input
                    #brief
                    class="input"
                    placeholder="What should the report cover? (optional)"
                    aria-label="What the report should cover"
                    maxlength="400"
                    (keydown.enter)="bloc.add({ type: 'draftRequested', brief: brief.value })"
                  />
                  <button
                    class="btn primary"
                    (click)="bloc.add({ type: 'draftRequested', brief: brief.value })"
                  >
                    ✦ Draft the sections
                  </button>
                  @if (emptySections().length) {
                    <button class="btn" (click)="bloc.add({ type: 'emptySectionsDrafted' })">
                      ✦ Write the {{ emptySections().length }} empty
                      {{ emptySections().length === 1 ? 'section' : 'sections' }}
                    </button>
                  }
                </div>
              }
              @case ('outlining') {
                <div class="draft-row">
                  <span class="muted"
                    >The assistant is reading the data and planning the sections…</span
                  >
                  <button class="btn ghost small" (click)="bloc.add({ type: 'draftStopped' })">
                    Stop
                  </button>
                </div>
              }
              @case ('outline') {
                @if (outline(); as o) {
                  <p class="muted">
                    The proposed sections. Change, remove or add any, then let the assistant write
                    them one by one, each with its charts.
                  </p>
                  <ol class="outline">
                    @for (s of o.sections; track $index) {
                      <li>
                        <input
                          class="input"
                          aria-label="Section heading"
                          [value]="s.heading"
                          (input)="editSection($index, 'heading', $any($event.target).value)"
                        />
                        <input
                          class="input faint"
                          aria-label="What the section answers"
                          [value]="s.ask"
                          (input)="editSection($index, 'ask', $any($event.target).value)"
                        />
                        <button
                          class="icon tiny"
                          aria-label="Remove the section"
                          (click)="removeSection($index)"
                        >
                          ×
                        </button>
                      </li>
                    }
                  </ol>
                  <div class="draft-row">
                    <button class="btn ghost small" (click)="addSection()">+ Section</button>
                    <span class="grow"></span>
                    <button class="btn ghost" (click)="bloc.add({ type: 'outlineDropped' })">
                      Discard
                    </button>
                    <button
                      class="btn primary"
                      [disabled]="!o.sections.length"
                      (click)="bloc.add({ type: 'outlineAccepted' })"
                    >
                      ✦ Write the sections
                    </button>
                  </div>
                }
              }
              @case ('writing') {
                @if (writing(); as w) {
                  <div class="draft-row">
                    <span class="muted"
                      >Writing section {{ w.done + 1 > w.total ? w.total : w.done + 1 }} of
                      {{ w.total }}{{ w.current ? ': ' + w.current : '' }}…</span
                    >
                    <progress [value]="w.done" [max]="w.total"></progress>
                    <button class="btn ghost small" (click)="bloc.add({ type: 'draftStopped' })">
                      Stop
                    </button>
                  </div>
                }
              }
            }
          </section>
        }
      }

      <article class="page">
        @if (r.blocks.length === 0) {
          <p class="faint empty">
            This report is empty.
            @if (editable()) {
              Add a heading, text or a chart below{{
                ai() ? ', or let the assistant draft the sections' : ''
              }}.
            }
          </p>
        }
        @for (b of r.blocks; track b.id; let first = $first, last = $last) {
          <div class="block" [class.editing]="canEdit()">
            @switch (b.type) {
              @case ('heading') {
                @if (canEdit()) {
                  <div class="heading-edit">
                    <select
                      class="level"
                      aria-label="Heading level"
                      [value]="'' + (b.level ?? 1)"
                      (change)="setLevel(b.id, $any($event.target).value)"
                    >
                      <option value="1">H1</option>
                      <option value="2">H2</option>
                      <option value="3">H3</option>
                    </select>
                    <input
                      class="h"
                      [class]="'h' + (b.level ?? 1)"
                      aria-label="Heading"
                      [value]="b.text ?? ''"
                      (input)="patch(b.id, { text: $any($event.target).value })"
                    />
                  </div>
                } @else {
                  <div
                    class="h"
                    [class]="'h' + (b.level ?? 1)"
                    role="heading"
                    [attr.aria-level]="(b.level ?? 1) + 1"
                  >
                    {{ b.text }}
                  </div>
                }
              }
              @case ('text') {
                @if (b.stale) {
                  <p class="stale">
                    The numbers were read again after this was written. Check it still matches them.
                  </p>
                }
                @if (canEdit()) {
                  <textarea
                    class="text"
                    rows="4"
                    [placeholder]="
                      b.title || 'Write here. **Bold**, and lines starting with - for a list.'
                    "
                    aria-label="Paragraph"
                    [value]="b.text ?? ''"
                    (input)="patch(b.id, { text: $any($event.target).value }); grow($event)"
                    (focus)="grow($event)"
                  ></textarea>
                  @if (ai() && b.text?.trim()) {
                    <div class="rewrite">
                      @if (state().rewriting === b.id) {
                        <span class="faint">Rewriting…</span>
                      } @else {
                        @for (w of rewrites; track w.how) {
                          <button
                            class="btn ghost small"
                            [disabled]="!!state().rewriting"
                            (click)="rewrite(b.id, w.how)"
                          >
                            {{ w.label }}
                          </button>
                        }
                      }
                    </div>
                  }
                } @else {
                  <app-report-text [text]="b.text ?? ''" />
                }
                @if (b.ai) {
                  <p class="note">
                    ✦ Written by the assistant{{
                      b.sources?.length ? ' from: ' + b.sources!.join('; ') : ''
                    }}
                  </p>
                }
              }
              @case ('chart') {
                <figure class="chart">
                  @if (picture(b); as src) {
                    <figcaption class="fig-title">{{ b.title ?? b.spec?.title }}</figcaption>
                    <img [src]="src" [alt]="b.title ?? b.spec?.title ?? 'Chart'" />
                  } @else if (frozenTable(b); as t) {
                    <figcaption class="fig-title">{{ b.title ?? b.spec?.title }}</figcaption>
                    <table class="table">
                      <thead>
                        <tr>
                          @for (c of t.columns; track $index) {
                            <th>{{ c }}</th>
                          }
                        </tr>
                      </thead>
                      <tbody>
                        @for (row of t.rows; track $index) {
                          <tr>
                            @for (v of row; track $index) {
                              <td>{{ v }}</td>
                            }
                          </tr>
                        }
                      </tbody>
                    </table>
                  } @else if (b.spec) {
                    <app-tile [tile]="tileOf(b)" [height]="240" [askable]="false" />
                  } @else {
                    <p class="faint">This chart has nothing to show yet.</p>
                  }
                  @if (canEdit()) {
                    <input
                      class="caption"
                      placeholder="Caption (optional)"
                      aria-label="Caption"
                      [value]="b.text ?? ''"
                      (input)="patch(b.id, { text: $any($event.target).value })"
                    />
                  } @else if (b.text) {
                    <p class="caption-view">{{ b.text }}</p>
                  }
                </figure>
              }
              @case ('kpis') {
                <div class="kpis">
                  @for (k of b.kpis ?? []; track $index) {
                    <div class="kpi">
                      @if (canEdit()) {
                        <input
                          class="k-label"
                          aria-label="Figure name"
                          [value]="k.label"
                          (input)="editKpi(b, $index, { label: $any($event.target).value })"
                        />
                        <input
                          class="k-value"
                          aria-label="Figure value"
                          [value]="k.value"
                          (input)="editKpi(b, $index, { value: $any($event.target).value })"
                        />
                        <input
                          class="k-note"
                          aria-label="Figure note"
                          placeholder="Note"
                          [value]="k.note ?? ''"
                          (input)="editKpi(b, $index, { note: $any($event.target).value })"
                        />
                        @if ((b.kpis?.length ?? 0) > 1) {
                          <button
                            class="icon tiny"
                            aria-label="Remove the figure"
                            (click)="removeKpi(b, $index)"
                          >
                            ×
                          </button>
                        }
                      } @else {
                        <span class="k-label">{{ k.label }}</span>
                        <span class="k-value">{{ k.value }}</span>
                        @if (k.note) {
                          <span class="k-note">{{ k.note }}</span>
                        }
                      }
                    </div>
                  }
                  @if (canEdit() && (b.kpis?.length ?? 0) < 8) {
                    <button class="btn ghost small" (click)="addKpi(b)">+ Figure</button>
                  }
                </div>
              }
              @case ('table') {
                @if (canEdit()) {
                  <input
                    class="caption strong"
                    aria-label="Table title"
                    placeholder="Table title"
                    [value]="b.title ?? ''"
                    (input)="patch(b.id, { title: $any($event.target).value })"
                  />
                  <textarea
                    class="text mono"
                    rows="4"
                    aria-label="Table: one row per line, cells separated by |"
                    placeholder="Name | Value"
                    [value]="tableText(b)"
                    (change)="editTable(b.id, $any($event.target).value)"
                    (focus)="grow($event)"
                  ></textarea>
                  <p class="faint hint">
                    One row per line; separate the cells with |. The first line is the header.
                  </p>
                } @else {
                  @if (b.title) {
                    <p class="fig-title">{{ b.title }}</p>
                  }
                  <table class="table">
                    <thead>
                      <tr>
                        @for (c of b.columns ?? []; track $index) {
                          <th>{{ c }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of b.rows ?? []; track $index) {
                        <tr>
                          @for (v of row; track $index) {
                            <td>{{ v }}</td>
                          }
                        </tr>
                      }
                    </tbody>
                  </table>
                }
              }
              @case ('pageBreak') {
                <div class="break" aria-label="Page break"><span>Page break</span></div>
              }
            }
            @if (canEdit()) {
              <div class="block-tools">
                @if (b.type === 'chart' && b.spec) {
                  <button
                    class="icon tiny"
                    title="Change the chart"
                    aria-label="Change the chart"
                    (click)="editing.set(b)"
                  >
                    ✎
                  </button>
                }
                <button
                  class="icon tiny"
                  title="Move up"
                  aria-label="Move up"
                  [disabled]="first"
                  (click)="bloc.add({ type: 'blockMoved', id: b.id, by: -1 })"
                >
                  ↑
                </button>
                <button
                  class="icon tiny"
                  title="Move down"
                  aria-label="Move down"
                  [disabled]="last"
                  (click)="bloc.add({ type: 'blockMoved', id: b.id, by: 1 })"
                >
                  ↓
                </button>
                <button
                  class="icon tiny"
                  title="Remove"
                  aria-label="Remove the block"
                  (click)="bloc.add({ type: 'blockRemoved', id: b.id })"
                >
                  ×
                </button>
              </div>
            }
          </div>
        }

        @if (canEdit()) {
          <div class="add">
            <span class="faint">Add</span>
            @for (a of add; track a.kind) {
              <button class="btn ghost small" (click)="addBlock(a.kind)">+ {{ a.label }}</button>
            }
          </div>
        }
      </article>

      @if (r.mine) {
        <p class="danger-zone">
          <button class="btn ghost small" (click)="remove()">Delete this report</button>
        </p>
      }
    }

    @if (addingChart()) {
      <app-tile-form (added)="chartAdded($event)" (closed)="addingChart.set(false)" />
    }
    @if (editing(); as b) {
      <app-tile-form
        [tile]="tileOf(b)"
        (added)="chartChanged(b.id, $event)"
        (closed)="editing.set(null)"
      />
    }
  `,
  styles: `
    :host {
      display: block;
      max-width: 920px;
      margin: 0 auto;
      padding: var(--sp-5) var(--sp-5) var(--sp-8);
    }
    .back {
      font-size: var(--fs-sm);
      text-decoration: none;
    }
    .head {
      display: flex;
      justify-content: space-between;
      gap: 16px;
      align-items: flex-start;
      margin: 12px 0 16px;
      flex-wrap: wrap;
    }
    .title-wrap {
      flex: 1;
      min-width: 260px;
    }
    .title {
      font: inherit;
      font-size: 28px;
      font-weight: 650;
      letter-spacing: -0.01em;
      margin: 0;
      border: 0;
      background: none;
      color: inherit;
      width: 100%;
      padding: 2px 0;
    }
    input.title:focus {
      outline: none;
      box-shadow: 0 2px 0 var(--focus);
    }
    .meta {
      margin: 4px 0 0;
      font-size: var(--fs-sm);
    }
    .badge {
      display: inline-block;
      padding: 1px 8px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line-strong);
      font-size: var(--fs-2xs);
      color: var(--fg-2);
    }
    .badge.final {
      border-color: var(--ok);
      color: var(--ok);
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
    .notice {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-bottom: 12px;
    }
    .auto-note {
      margin: 0 0 8px;
      font-size: var(--fs-sm);
    }
    .auto-note.warn {
      color: var(--warn);
    }
    .period {
      margin: 0 0 8px;
    }
    .warn {
      color: var(--warn, inherit);
    }
    .dates {
      display: inline-flex;
      gap: 6px;
      align-items: center;
    }
    .dates .input {
      width: auto;
    }
    .toolbar {
      display: flex;
      gap: 16px;
      align-items: center;
      flex-wrap: wrap;
      margin-bottom: 12px;
    }
    .vis {
      display: flex;
      gap: 6px;
      align-items: center;
      font-size: var(--fs-sm);
    }
    .draft {
      padding: 12px 14px;
      margin-bottom: 16px;
    }
    .draft p {
      margin: 0 0 8px;
    }
    .draft-row {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .draft-row .input {
      flex: 1;
      min-width: 220px;
    }
    .grow {
      flex: 1;
    }
    .outline {
      margin: 0 0 8px;
      padding-left: 22px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .outline li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) auto;
      gap: 6px;
      align-items: center;
    }
    .page {
      background: var(--surface);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      padding: 40px 48px;
      min-height: 320px;
    }
    .empty {
      text-align: center;
      padding: 48px 0;
    }
    .block {
      position: relative;
      padding: 4px 0;
    }
    .block.editing:hover,
    .block.editing:focus-within {
      background: linear-gradient(90deg, var(--hover), transparent 70%);
      border-radius: 6px;
    }
    .block-tools {
      position: absolute;
      top: 2px;
      right: -40px;
      display: none;
      flex-direction: column;
      gap: 2px;
    }
    .block:hover .block-tools,
    .block:focus-within .block-tools {
      display: flex;
    }
    .heading-edit {
      display: flex;
      gap: 6px;
      align-items: center;
    }
    .level {
      font-size: var(--fs-2xs);
      border: 1px solid var(--line);
      border-radius: 6px;
      background: var(--surface);
      color: var(--fg-3);
    }
    .h {
      font: inherit;
      font-weight: 650;
      border: 0;
      background: none;
      color: inherit;
      width: 100%;
      padding: 4px 0;
    }
    .h1 {
      font-size: 21px;
      margin-top: 14px;
    }
    .h2 {
      font-size: 17px;
      margin-top: 10px;
    }
    .h3 {
      font-size: 15px;
    }
    .text,
    .caption {
      width: 100%;
      font: inherit;
      line-height: 1.55;
      border: 1px solid transparent;
      border-radius: 6px;
      background: none;
      color: inherit;
      resize: none;
      padding: 4px 6px;
      margin-left: -6px;
    }
    .text:focus,
    .caption:focus,
    .h:focus {
      outline: none;
      border-color: var(--line-strong);
      background: var(--surface);
    }
    .caption {
      font-size: var(--fs-sm);
      color: var(--fg-2);
    }
    .caption.strong {
      font-weight: 600;
      color: inherit;
    }
    .caption-view {
      font-size: var(--fs-sm);
      color: var(--fg-2);
      margin: 4px 0 0;
    }
    .note,
    .hint {
      font-size: var(--fs-2xs);
      color: var(--fg-3);
      margin: 2px 0 8px;
    }
    .stale {
      font-size: var(--fs-2xs);
      color: var(--warn);
      margin: 4px 0;
    }
    .rewrite {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
    }
    .chart {
      margin: 10px 0;
    }
    .chart img {
      width: 100%;
      height: auto;
    }
    .fig-title {
      font-weight: 600;
      font-size: var(--fs-sm);
      margin-bottom: 6px;
    }
    .kpis {
      display: flex;
      gap: 12px;
      flex-wrap: wrap;
      align-items: flex-start;
      margin: 10px 0;
    }
    .kpi {
      position: relative;
      display: flex;
      flex-direction: column;
      min-width: 140px;
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: 10px;
    }
    .kpi input {
      font: inherit;
      border: 0;
      background: none;
      color: inherit;
      padding: 0;
    }
    .k-label {
      font-size: var(--fs-2xs);
      color: var(--fg-2);
    }
    .k-value {
      font-size: 22px;
      font-weight: 650;
    }
    .k-note {
      font-size: var(--fs-2xs);
      color: var(--fg-3);
    }
    .kpi .icon.tiny {
      position: absolute;
      top: 2px;
      right: 2px;
    }
    .break {
      border-top: 1px dashed var(--line-strong);
      margin: 16px 0;
      text-align: center;
      line-height: 0;
    }
    .break span {
      background: var(--surface);
      padding: 0 8px;
      font-size: var(--fs-2xs);
      color: var(--fg-3);
    }
    .add {
      display: flex;
      gap: 4px;
      align-items: center;
      flex-wrap: wrap;
      margin-top: 24px;
      padding-top: 12px;
      border-top: 1px solid var(--line);
    }
    .danger-zone {
      text-align: right;
      margin-top: 16px;
    }
    @media (max-width: 760px) {
      .page {
        padding: 20px 16px;
      }
      .block-tools {
        position: static;
        flex-direction: row;
        display: flex;
        justify-content: flex-end;
      }
    }
  `,
})
export class ReportEditor implements OnChanges {
  protected readonly bloc = inject(ReportEditorBloc);
  /** Route param `:id`. */
  readonly id = input.required<string>();

  protected readonly state = this.bloc.state;
  protected readonly report = this.bloc.report;
  protected readonly editable = this.bloc.editable;
  protected readonly final = this.bloc.final;
  protected readonly busy = this.bloc.busy;
  protected readonly emptySections = this.bloc.emptySections;
  protected readonly canEdit = computed(() => this.editable() && !this.final());
  private readonly assist = inject(AssistService);
  protected readonly ai = this.assist.available;
  /** Users who are strangers to each other have no one to share with. */
  protected readonly canShare = !inject(PORTAL_CONFIG, { optional: true })?.separateUsers;
  protected readonly access = inject(Access);
  /** What to say about an automatic report's AI summary. */
  protected readonly aiText = computed(() => {
    const a = this.report()?.automatic;
    return a ? aiLine(a) : null;
  });
  protected readonly ranges = REPORT_RANGES;
  protected readonly dataOlder = this.bloc.dataOlder;
  /** True when the report covers custom dates rather than a period up to the newest data. */
  protected readonly custom = computed(() => !!(this.report()?.from && this.report()?.to));
  /** The first and last day the report covers, for the date inputs. */
  protected readonly days = computed(() => {
    const r = this.report();
    return r ? periodDays(r, this.bloc.dataEnd()) : { from: '', to: '' };
  });
  protected readonly dates = computed(() => {
    const r = this.report();
    return r ? periodDates(r, this.bloc.dataEnd(), Math.floor(Date.now() / 1000)) : '';
  });
  protected readonly rangeName = computed(
    () => REPORT_RANGES.find((x) => x.id === this.report()?.range)?.label ?? '',
  );
  /** The day of the newest ingested data, in words. */
  protected readonly newestDay = computed(() =>
    periodDates(
      { range: null, from: iso(this.bloc.dataEnd() - 1), to: iso(this.bloc.dataEnd()) },
      this.bloc.dataEnd(),
      Math.floor(Date.now() / 1000),
    ),
  );
  /** Custom dates that start after the newest data: the newest data's day, else null. */
  protected readonly outside = computed(() => {
    const r = this.report();
    if (!r?.from || !r.to || this.final()) return null;
    return Date.parse(r.from) / 1000 >= this.bloc.dataEnd() ? this.newestDay() : null;
  });
  protected readonly add = ADD;
  protected readonly rewrites: { how: RewriteHow; label: string }[] = [
    { how: 'clearer', label: '✦ Clearer' },
    { how: 'shorter', label: '✦ Shorter' },
    { how: 'longer', label: '✦ Longer' },
    { how: 'translate', label: '✦ Translate…' },
  ];
  protected readonly outline = computed(() => {
    const d = this.state().draft;
    return d.phase === 'outline' ? d.outline : null;
  });
  protected readonly writing = computed(() => {
    const d = this.state().draft;
    return d.phase === 'writing' ? d : null;
  });
  protected readonly addingChart = signal(false);
  protected readonly editing = signal<ReportBlock | null>(null);
  private readonly tiles = new WeakMap<object, DashboardTile>();
  /** Pictures of frozen charts, by snapshot, so each is drawn once. */
  private readonly pictures = new WeakMap<object, string | null>();

  constructor() {
    void this.assist.check();
  }

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', id: this.id() });
  }

  protected pickDates(from: string, to: string): void {
    this.bloc.add({ type: 'datesPicked', from, to });
  }

  protected patch(id: string, patch: Partial<ReportBlock>): void {
    this.bloc.add({ type: 'blockEdited', id, patch });
  }

  protected setLevel(id: string, value: string): void {
    this.patch(id, { level: (Number(value) || 1) as 1 | 2 | 3 });
  }

  protected addBlock(kind: ReportBlockType): void {
    if (kind === 'chart') this.addingChart.set(true);
    else this.bloc.add({ type: 'blockAdded', kind, after: null });
  }

  /**
   * The tile of a chart block, the same object while its spec is the same: the tile card and the chart form both
   * start over when they get a new tile, which an edit elsewhere or a save would otherwise cause.
   */
  protected tileOf(b: ReportBlock): DashboardTile {
    const spec = b.spec!;
    let tile = this.tiles.get(spec);
    if (!tile || tile.id !== b.id) {
      tile = { id: b.id, spec, width: 12 };
      this.tiles.set(spec, tile);
    }
    return tile;
  }

  protected chartAdded(tile: DashboardTile): void {
    const r = this.report();
    if (!r) return;
    this.addingChart.set(false);
    this.bloc.add({ type: 'blocksReplaced', blocks: [...r.blocks, chart(onPeriod(tile.spec, r))] });
  }

  protected chartChanged(id: string, tile: DashboardTile): void {
    this.editing.set(null);
    this.patch(id, { spec: tile.spec, title: tile.spec.title, snapshot: null });
  }

  /** True when a chart shows the numbers kept with it: in a final report, or when it has no tile to read them from. */
  private frozen(b: ReportBlock): boolean {
    return this.final() || !b.spec;
  }

  /** A frozen chart's picture: drawn from its snapshot, as the export draws it. */
  protected picture(b: ReportBlock): string | null {
    if (!this.frozen(b) || !b.snapshot || b.snapshot.shape === 'table') return null;
    if (!this.pictures.has(b.snapshot)) {
      this.pictures.set(
        b.snapshot,
        chartImage(b.snapshot, { width: 800, height: chartHeight(b.snapshot, 800), scale: 2 }),
      );
    }
    return this.pictures.get(b.snapshot) ?? null;
  }

  /** A frozen chart's numbers as a table: for a table, and where no picture can be drawn. */
  protected frozenTable(b: ReportBlock) {
    return this.frozen(b) && b.snapshot ? snapshotTable(b.snapshot, cell) : null;
  }

  protected editKpi(b: ReportBlock, i: number, change: Partial<ReportKpi>): void {
    this.patch(b.id, { kpis: (b.kpis ?? []).map((k, j) => (j === i ? { ...k, ...change } : k)) });
  }

  protected addKpi(b: ReportBlock): void {
    this.patch(b.id, { kpis: [...(b.kpis ?? []), { label: 'Figure', value: '0' }] });
  }

  protected removeKpi(b: ReportBlock, i: number): void {
    this.patch(b.id, { kpis: (b.kpis ?? []).filter((_, j) => j !== i) });
  }

  protected tableText(b: ReportBlock): string {
    return [b.columns ?? [], ...(b.rows ?? [])].map((r) => r.join(' | ')).join('\n');
  }

  protected editTable(id: string, text: string): void {
    const lines = text
      .split('\n')
      .map((l) => l.split('|').map((c) => c.trim()))
      .filter((cells) => cells.some((c) => c));
    const [columns = [''], ...rows] = lines;
    this.patch(id, {
      columns: columns.slice(0, 20),
      rows: rows.slice(0, 500).map((r) => r.slice(0, 20)),
    });
  }

  protected rewrite(id: string, how: RewriteHow): void {
    const language = how === 'translate' ? prompt('Translate into which language?', 'Greek') : '';
    if (how === 'translate' && !language) return;
    this.bloc.add({ type: 'rewriteRequested', id, how, language: language ?? undefined });
  }

  protected editSection(i: number, field: 'heading' | 'ask', value: string): void {
    const o = this.outline();
    if (!o) return;
    this.bloc.add({
      type: 'outlineEdited',
      outline: {
        ...o,
        sections: o.sections.map((s, j) => (j === i ? { ...s, [field]: value } : s)),
      },
    });
  }

  protected removeSection(i: number): void {
    const o = this.outline();
    if (o)
      this.bloc.add({
        type: 'outlineEdited',
        outline: { ...o, sections: o.sections.filter((_, j) => j !== i) },
      });
  }

  protected addSection(): void {
    const o = this.outline();
    if (o && o.sections.length < 12) {
      this.bloc.add({
        type: 'outlineEdited',
        outline: { ...o, sections: [...o.sections, { heading: 'New section', ask: '' }] },
      });
    }
  }

  /** A textarea as tall as its text. */
  protected grow(e: Event): void {
    const t = e.target as HTMLTextAreaElement;
    t.style.height = 'auto';
    t.style.height = `${t.scrollHeight + 2}px`;
  }

  protected remove(): void {
    if (confirm('Delete this report? This cannot be undone.')) void this.bloc.remove();
  }
}
