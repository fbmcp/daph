// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import {
  getWorkflow,
  listWorkflows,
  runSandbox,
  storeWorkflowConfig,
} from '../api/generated/functions';
import { ConfigChange, JsonObject, RowDto, SandboxRunResponse } from '../api/generated/models';
import { RowDrawer } from '../graphs/row-drawer';
import { RowsTable } from '../graphs/rows-table';
import { formatDuration, OUTCOME_TOKEN, isOutcome } from '../graphs/rules';
import { ConfigEditor, configParseError } from '../settings/config-editor';
import { SegPill } from '../ui/seg-pill';
import {
  configDiff,
  filterLines,
  headline,
  limitNote,
  inputProblem,
  isWorkflowId,
  needsMachineName,
  resultRows,
  stoppedText,
  terminalLines,
  truncatedNote,
  VERDICT_TEXT,
  VerdictFilter,
  versionWarning,
  whyNot,
  withId,
} from './sandbox-model';
import { SandboxService } from './sandbox-service';

type Tab = 'files' | 'lines' | 'matches' | 'rules' | 'summary';

/** The workflow a config came from: saving makes its next revision. */
interface Base {
  workflowId: string;
  revision: number | string;
  eTag: string;
  text: string;
}

const LINES_SHOWN = 500;

/**
 * The workflow sandbox (docs/features/sandbox.md): run a config on a pasted sample or an uploaded file through
 * fbmcp-w's real pipeline on the server, see what it would extract, match and count, and why a line did not
 * match. Nothing is stored; the config is saved only through "Save".
 */
@Component({
  selector: 'app-sandbox-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ConfigEditor, RowsTable, RowDrawer, RouterLink, SegPill],
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
  template: `
    <div class="head">
      <div>
        <h2>Sandbox</h2>
        <p class="muted sub">
          Try a workflow config on a sample file. It runs through the agents' engine on the server;
          nothing is stored, and a refresh clears the page.
        </p>
      </div>
      <div class="actions">
        <button class="btn ghost" [disabled]="!dirty()" (click)="discard()">Discard</button>
        <button
          class="btn primary"
          [disabled]="!!parseError() || !sandbox.visible()"
          (click)="openSave()"
        >
          {{ base() ? 'Save…' : 'Save as workflow…' }}
        </button>
      </div>
    </div>

    @if (sandbox.permitted() === false) {
      <div class="error-box note">The sandbox is for operators. Your role cannot run it.</div>
    } @else if (sandbox.statusFailed()) {
      <div class="error-box note">The server did not say whether the sandbox can run.</div>
    } @else if (sandbox.status(); as st) {
      @if (!st.available) {
        <div class="note warn">The sandbox cannot run: {{ st.reason }}.</div>
      }
      @if (versionNote(); as v) {
        <div class="note warn">{{ v }}</div>
      }
    }
    @if (notice(); as m) {
      <div class="note fade-in" [class.error-box]="m.kind === 'error'" [class.ok]="m.kind === 'ok'">
        {{ m.text }}
        @if (m.link) {
          <a [routerLink]="m.link">Open it in Settings</a>
        }
      </div>
    }

    @if (saving(); as s) {
      <section class="panel save fade-in">
        <div class="panel-head">
          <h2>Save</h2>
          <button class="btn ghost small" (click)="saving.set(null)">Cancel</button>
        </div>
        <div class="save-body">
          @if (base(); as b) {
            <div class="seg" appSegPill role="group" aria-label="Save as">
              <button [class.on]="s.as === 'revision'" (click)="saveAs('revision')">
                New revision of {{ b.workflowId }}
              </button>
              <button [class.on]="s.as === 'new'" (click)="saveAs('new')">New workflow</button>
            </div>
          }
          @if (s.as === 'new') {
            <label class="field">
              <span class="muted">Workflow id</span>
              <input
                class="mono"
                [value]="s.name"
                (input)="saveName($any($event.target).value)"
                placeholder="sales-2026"
                spellcheck="false"
              />
              <span class="faint hint">
                Lowercase letters, digits, "-" and "_"; the config's <span class="mono">id</span> is
                set to it.
              </span>
            </label>
          } @else if (base(); as b) {
            <p class="muted">
              Changes from revision <span class="mono">{{ b.revision }}</span>, saved only if no one
              saved a newer one since:
            </p>
            @for (c of changes(); track c.path) {
              <div class="change">
                <div class="path mono">{{ c.path }}</div>
                <div class="from mono">− {{ show(c.from) }}</div>
                <div class="to mono">+ {{ show(c.to) }}</div>
              </div>
            } @empty {
              <p class="faint">No differences.</p>
            }
          }
          <div class="save-actions">
            <button class="btn primary" [disabled]="!canSave() || s.busy" (click)="save()">
              {{ s.busy ? 'Saving…' : 'Save' }}
            </button>
          </div>
        </div>
      </section>
    }

    <div class="grid">
      <section class="panel">
        <app-config-editor
          [(text)]="text"
          height="440px"
          [status]="base() ? 'From ' + base()!.workflowId + ' r' + base()!.revision : 'Not saved'"
        >
          <div class="start">
            <label>
              <span class="muted">Start from</span>
              <select (change)="startFrom($any($event.target).value)">
                <option value="">{{ base()?.workflowId ?? '—' }}</option>
                @for (w of workflows.value()?.items ?? []; track w.id) {
                  @if (w.id !== base()?.workflowId) {
                    <option [value]="w.id">{{ w.id }}</option>
                  }
                }
              </select>
            </label>
          </div>
          @if (issues().length) {
            <ul class="issues">
              @for (i of issues(); track $index) {
                <li [class.bad]="i.severity !== 'warning'">
                  <span class="mono path">{{ i.path || '/' }}</span> {{ i.message }}
                </li>
              }
            </ul>
          }
        </app-config-editor>
      </section>

      <section class="panel logs">
        <div class="panel-head">
          <div class="seg" appSegPill role="group" aria-label="Input">
            <button [class.on]="inputMode() === 'paste'" (click)="inputMode.set('paste')">
              Paste
            </button>
            <button [class.on]="inputMode() === 'upload'" (click)="inputMode.set('upload')">
              Upload file
            </button>
          </div>
          <span class="faint small-text">up to {{ maxText() }}</span>
        </div>
        <div class="logs-body">
          @if (inputMode() === 'paste') {
            <textarea
              class="mono paste"
              placeholder="Paste sample lines or CSV/JSON rows here"
              spellcheck="false"
              wrap="off"
              [value]="pasted()"
              (input)="pasted.set($any($event.target).value)"
            ></textarea>
            <label class="field inline">
              <span class="muted">File name</span>
              <input
                class="mono"
                [value]="fileName()"
                (input)="fileName.set($any($event.target).value)"
                title="The name the pasted data gets. A name ending in .zip is the archive's name, as archive-name sources see it in production; any other name is the file's."
              />
            </label>
          } @else {
            <label class="drop">
              <input type="file" (change)="pick($any($event.target).files)" />
              @if (file(); as f) {
                <span class="mono">{{ f.name }}</span>
                <span class="faint">{{ size(f.size) }}</span>
              } @else {
                <span class="muted">Choose a CSV, Excel workbook, log file, or ZIP/CAB archive</span>
              }
            </label>
          }
          @if (askMachine()) {
            <label class="field inline">
              <span class="muted">Machine name</span>
              <input
                class="mono"
                [value]="machineName()"
                (input)="machineName.set($any($event.target).value)"
                placeholder="source-01"
                title="The config takes the source from the machine name; the sandbox runs on the server, so give the one to test."
              />
            </label>
          }
          <div class="run-row">
            <span class="faint">{{ inputNote() ?? '' }}</span>
            <button class="btn primary" [disabled]="!canRun()" (click)="run()">
              {{ running() ? 'Running…' : 'Run' }}
            </button>
          </div>
        </div>
      </section>
    </div>

    @if (running()) {
      <section class="panel result">
        <div class="skeleton" style="height: 160px; margin: 16px"></div>
      </section>
    } @else if (result(); as r) {
      <section class="panel result fade-in">
        @if (stopped(); as s) {
          <div class="error-box note">{{ s }}</div>
        } @else if (r.status === 'invalid') {
          <div class="error-box note">
            The config has errors (listed above the editor); nothing ran.
          </div>
        } @else {
          <div class="terminals">
            @for (t of terminals(); track t.archive) {
              <div class="terminal">
                <span class="muted">Terminal</span>
                @if (t.terminal !== null) {
                  <b class="mono">{{ t.terminal || '(empty)' }}</b>
                  <span class="muted">{{ t.how }}</span>
                } @else {
                  <b class="bad">none</b>
                  <span class="muted">{{ t.how }}: {{ t.error }}</span>
                }
              </div>
            } @empty {
              <div class="terminal muted">No archive was read.</div>
            }
          </div>
          @if (limit(); as n) {
            <div class="note warn pad-x">{{ n }}</div>
          }
          <div class="panel-head tabs-head">
            <div class="seg" appSegPill role="tablist" aria-label="Result">
              @for (t of tabs; track t.id) {
                <button role="tab" [class.on]="tab() === t.id" (click)="tab.set(t.id)">
                  {{ t.label }}
                </button>
              }
            </div>
            <span class="muted small-text">{{ head() }} · {{ ms(r.durationMs) }}</span>
          </div>

          @switch (tab()) {
            @case ('files') {
              <div class="pad">
                @if (r.run?.error) {
                  <div class="error-box">{{ r.run?.error }}</div>
                }
                @for (w of r.run?.warnings ?? []; track $index) {
                  <div class="note warn">{{ w }}</div>
                }
                <table class="table">
                  <thead>
                    <tr>
                      <th>Archive</th>
                      <th>Status</th>
                      <th class="num">Files</th>
                      <th>Terminal</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (a of r.run?.archives ?? []; track a.path) {
                      <tr>
                        <td class="mono">{{ a.path }}</td>
                        <td>{{ a.status }}</td>
                        <td class="num mono">{{ a.files }}</td>
                        <td class="mono">{{ a.terminal ?? '—' }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
                <table class="table">
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>Extract</th>
                      <th>Parse</th>
                      <th class="num">Lines</th>
                      <th class="num">Matched</th>
                      <th class="num">Malformed</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (f of r.run?.files ?? []; track $index) {
                      <tr>
                        <td class="mono">
                          @if (f.innerArchive) {
                            <span class="faint">{{ f.innerArchive }} › </span>
                          }
                          {{ f.path }}
                          @if (f.error) {
                            <div class="bad small-text">{{ f.error }}</div>
                          }
                        </td>
                        <td>{{ f.extractStatus }}</td>
                        <td>{{ f.parseStatus ?? '—' }}</td>
                        <td class="num mono">{{ f.recordsSeen }}</td>
                        <td class="num mono">{{ f.recordsMatched }}</td>
                        <td class="num mono">{{ f.recordsMalformed }}</td>
                      </tr>
                    } @empty {
                      <tr>
                        <td colspan="6" class="muted">No file matched the extract settings.</td>
                      </tr>
                    }
                  </tbody>
                </table>
              </div>
            }
            @case ('lines') {
              <div class="lines-bar">
                <div class="seg" appSegPill role="group" aria-label="Verdict">
                  @for (v of verdicts(); track v.id) {
                    <button [class.on]="verdict() === v.id" (click)="verdict.set(v.id)">
                      {{ v.label }} <span class="faint">{{ v.count }}</span>
                    </button>
                  }
                </div>
                <input
                  class="search"
                  placeholder="Find text"
                  [value]="lineText()"
                  (input)="lineText.set($any($event.target).value)"
                />
              </div>
              @if (r.lines?.truncated) {
                <div class="note warn pad-x">
                  Only the first {{ r.lines?.lines?.length }} lines have details; the counts cover
                  all {{ r.lines?.total }}.
                </div>
              }
              <div class="lines">
                @for (l of shownLines(); track $index) {
                  <div class="line" [attr.data-v]="l.verdict">
                    <span class="faint mono loc" [title]="l.file">{{ l.line }}</span>
                    <span class="verdict">{{ verdictText[l.verdict] ?? l.verdict }}</span>
                    <div class="body">
                      <!-- prettier-ignore -->
                      <!-- No whitespace inside: .text keeps it (pre-wrap) and it would indent the line. -->
                      <div class="mono text">{{ l.text }}@if (l.textTruncated) {<span class="faint">…</span>}</div>
                      @if (why(l); as w) {
                        <div class="why">
                          @if (w.path) {
                            Rejected by <span class="mono">{{ w.text }}</span>
                            <span class="faint mono"> at {{ w.path }}</span>
                          } @else {
                            {{ w.text }}
                          }
                        </div>
                      }
                      @if (l.ruleSteps.length) {
                        <div class="steps">
                          @for (s of l.ruleSteps; track s) {
                            <span class="chip mono">{{ s }}</span>
                          }
                        </div>
                      }
                    </div>
                  </div>
                } @empty {
                  <p class="muted pad">No lines match.</p>
                }
                @if (moreLines() > 0) {
                  <p class="faint pad">
                    {{ moreLines() }} more; narrow with the filters above to see them.
                  </p>
                }
              </div>
            }
            @case ('matches') {
              @if (rowsNote(); as n) {
                <div class="note warn pad-x">{{ n }}</div>
              }
              <app-rows-table
                [source]="rows().rows"
                [selected]="openRow()?.id?.toString()"
                (open)="open($event)"
              />
            }
            @case ('rules') {
              @if ((r.run?.rules?.rules ?? []).length === 0) {
                <p class="muted pad">This config has no rules.</p>
              } @else {
                <table class="table">
                  <thead>
                    <tr>
                      <th>Rule</th>
                      <th>Kind</th>
                      <th class="num">Flows</th>
                      @for (o of outcomes; track o) {
                        <th class="num">{{ o }}</th>
                      }
                      <th class="num">Dropped</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (c of r.run?.rules?.rules ?? []; track c.name) {
                      <tr
                        class="clickable"
                        [class.on]="rule() === c.name"
                        (click)="rule.set(rule() === c.name ? undefined : c.name)"
                      >
                        <td class="mono">{{ c.name }}</td>
                        <td>{{ c.kind }}</td>
                        <td class="num mono">{{ c.instances }}</td>
                        @for (o of outcomes; track o) {
                          <td class="num mono">
                            <span
                              class="dot"
                              [style.background]="'var(' + outcomeToken(o) + ')'"
                            ></span>
                            {{ outcomeCount(c.name, o) }}
                          </td>
                        }
                        <td class="num mono">{{ c.dropped }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
                @if (flowsNote(); as n) {
                  <div class="note warn pad-x">{{ n }}</div>
                }
                <app-rows-table
                  [source]="ruleFlows()"
                  [rule]="rule() ?? 'all rules'"
                  [selected]="openRow()?.id?.toString()"
                  (open)="open($event)"
                />
              }
            }
            @case ('summary') {
              <div class="pad">
                <h3>Summary</h3>
                <table class="table">
                  <thead>
                    <tr>
                      @for (k of summaryKeys(); track k) {
                        <th>{{ k }}</th>
                      }
                      <th class="num">Matched</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (s of r.run?.summary ?? []; track $index) {
                      <tr>
                        @for (k of summaryKeys(); track k) {
                          <td class="mono">{{ s.group[k] }}</td>
                        }
                        <td class="num mono">{{ s.matched }}</td>
                      </tr>
                    } @empty {
                      <tr>
                        <td class="muted" [attr.colspan]="summaryKeys().length + 1">
                          Nothing counted.
                        </td>
                      </tr>
                    }
                  </tbody>
                </table>
                @if ((r.run?.categories ?? []).length) {
                  <h3>Categories</h3>
                  <table class="table">
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>Value</th>
                        <th>Day</th>
                        <th class="num">Matched</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (c of r.run?.categories ?? []; track $index) {
                        <tr>
                          <td class="mono">{{ c.name }}</td>
                          <td class="mono">{{ c.value }}</td>
                          <td class="mono">{{ c.day }}</td>
                          <td class="num mono">{{ c.matched }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                }
                @if ((r.run?.rules?.summary ?? []).length) {
                  <h3>Rule summary</h3>
                  <table class="table">
                    <thead>
                      <tr>
                        <th>Rule</th>
                        <th>Outcome</th>
                        <th>Terminal</th>
                        <th>Day</th>
                        <th class="num">Flows</th>
                        <th class="num">p50</th>
                        <th class="num">p95</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (s of r.run?.rules?.summary ?? []; track $index) {
                        <tr>
                          <td class="mono">{{ s.rule }}</td>
                          <td>{{ s.outcome }}</td>
                          <td class="mono">{{ s.terminal }}</td>
                          <td class="mono">{{ s.day }}</td>
                          <td class="num mono">{{ s.count }}</td>
                          <td class="num mono">{{ dur(s.durP50Ms) }}</td>
                          <td class="num mono">{{ dur(s.durP95Ms) }}</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                }
              </div>
            }
          }
        }
      </section>
    }

    @if (openRow(); as row) {
      <app-row-drawer [given]="row" (closed)="openRow.set(null)" />
    }
  `,
  styles: `
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      flex-wrap: wrap;
    }
    h2 {
      margin: 0;
    }
    .sub {
      margin: 4px 0 0;
      max-width: 720px;
    }
    .actions {
      display: flex;
      gap: 8px;
    }
    .note {
      margin-top: 12px;
      padding: 10px 14px;
      border-radius: var(--r-sm);
      border: 1px solid var(--line);
    }
    .note.ok {
      border-color: color-mix(in srgb, var(--ok) 40%, transparent);
      color: var(--ok);
    }
    .note.warn {
      border-color: color-mix(in srgb, var(--s4) 45%, transparent);
      color: var(--s4);
    }
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 440px);
      gap: 16px;
      margin-top: 16px;
      align-items: start;
    }
    .start {
      padding: 8px 16px;
      border-bottom: 1px solid var(--line);
      font-size: 12px;
    }
    .start label {
      display: flex;
      gap: 8px;
      align-items: center;
    }
    .issues {
      margin: 0;
      padding: 8px 16px 8px 32px;
      border-bottom: 1px solid var(--line);
      font-size: 12.5px;
      color: var(--s4);
    }
    .issues .bad {
      color: var(--danger);
    }
    .issues .path {
      color: var(--fg-2);
    }
    .logs-body {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 12px 16px 16px;
    }
    .paste {
      min-height: 300px;
      resize: vertical;
      font-size: 12.5px;
      padding: 8px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--surface);
      color: var(--fg);
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 13px;
    }
    .field.inline {
      flex-direction: row;
      align-items: center;
      gap: 8px;
    }
    .field input {
      height: 30px;
      padding: 0 8px;
      min-width: 220px;
    }
    .hint {
      font-size: 12px;
    }
    .drop {
      display: flex;
      flex-direction: column;
      gap: 6px;
      align-items: flex-start;
      padding: 24px 16px;
      border: 1px dashed var(--line);
      border-radius: var(--r-sm);
    }
    .run-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .small-text {
      font-size: 12px;
    }
    .result {
      margin-top: 16px;
    }
    .result > .note {
      margin: 16px;
    }
    .terminals {
      padding: 12px 16px;
      border-bottom: 1px solid var(--line);
    }
    .terminal {
      display: flex;
      gap: 10px;
      align-items: baseline;
      flex-wrap: wrap;
    }
    .bad {
      color: var(--danger);
    }
    .tabs-head {
      flex-wrap: wrap;
      gap: 8px;
    }
    .pad {
      padding: 12px 16px;
    }
    .pad-x {
      margin: 8px 16px;
    }
    .pad .table + .table,
    h3 {
      margin-top: 16px;
    }
    h3 {
      font-size: 13px;
      margin-bottom: 6px;
    }
    .num {
      text-align: right;
    }
    .lines-bar {
      display: flex;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      flex-wrap: wrap;
      border-bottom: 1px solid var(--line);
    }
    .search {
      height: 30px;
      padding: 0 8px;
      min-width: 200px;
    }
    .lines {
      max-height: 560px;
      overflow: auto;
    }
    .line {
      display: grid;
      grid-template-columns: 28px 96px minmax(0, 1fr);
      gap: 12px;
      padding: 6px 16px 6px 13px;
      border-bottom: 1px solid var(--line);
      font-size: 12.5px;
      border-left: 3px solid transparent;
    }
    .line[data-v='matched'] {
      border-left-color: var(--ok);
    }
    .line[data-v='stepOnly'] {
      border-left-color: var(--focus);
    }
    .line[data-v='notMatched'] .text {
      color: var(--fg-3);
    }
    .line[data-v='malformed'] {
      border-left-color: var(--danger);
    }
    .loc {
      text-align: right;
    }
    .verdict {
      color: var(--fg-2);
    }
    .text {
      white-space: pre-wrap;
      word-break: break-all;
    }
    .why {
      margin-top: 2px;
      color: var(--s4);
    }
    .steps {
      display: flex;
      gap: 4px;
      margin-top: 4px;
      flex-wrap: wrap;
    }
    .chip {
      padding: 1px 8px;
      border: 1px solid var(--line);
      border-radius: 999px;
      font-size: 11.5px;
    }
    .dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      margin-right: 4px;
    }
    tr.on {
      background: var(--hover);
    }
    .save {
      margin-top: 16px;
    }
    .save-body {
      padding: 12px 16px 16px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .save-actions {
      display: flex;
      justify-content: flex-end;
    }
    .small {
      height: 26px;
    }
    .change {
      padding: 6px 0;
      border-bottom: 1px solid var(--line);
      word-break: break-all;
      font-size: 12.5px;
    }
    .path {
      color: var(--fg-2);
    }
    .from {
      color: var(--danger);
    }
    .to {
      color: var(--ok);
    }
    @media (max-width: 1080px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class SandboxPage {
  private readonly api = inject(Api);
  protected readonly sandbox = inject(SandboxService);

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'files', label: 'Files' },
    { id: 'lines', label: 'Lines' },
    { id: 'matches', label: 'Matches' },
    { id: 'rules', label: 'Rules' },
    { id: 'summary', label: 'Summary' },
  ];
  protected readonly outcomes = ['completed', 'failed', 'timeout', 'abandoned'] as const;
  protected readonly verdictText = VERDICT_TEXT;

  protected readonly text = signal('{}');
  protected readonly base = signal<Base | null>(null);
  protected readonly inputMode = signal<'paste' | 'upload'>('paste');
  protected readonly pasted = signal('');
  protected readonly fileName = signal('paste.log');
  protected readonly file = signal<File | null>(null);
  protected readonly machineName = signal('');
  protected readonly running = signal(false);
  protected readonly result = signal<SandboxRunResponse | null>(null);
  protected readonly notice = signal<{
    kind: 'ok' | 'error';
    text: string;
    link?: string[];
  } | null>(null);
  protected readonly saving = signal<{
    as: 'revision' | 'new';
    name: string;
    busy: boolean;
  } | null>(null);

  protected readonly tab = signal<Tab>('lines');
  protected readonly verdict = signal<VerdictFilter>('all');
  protected readonly lineText = signal('');
  protected readonly rule = signal<string | undefined>(undefined);
  protected readonly openRow = signal<RowDto | null>(null);

  protected readonly workflows = resource({
    loader: () => this.api.invoke(listWorkflows, { PageSize: 500 }),
  });

  protected readonly parseError = computed(() => configParseError(this.text()));
  private readonly config = computed(() =>
    this.parseError() ? null : (JSON.parse(this.text() || '{}') as Record<string, unknown>),
  );
  protected readonly askMachine = computed(() => needsMachineName(this.config()));

  /** Config edits, input or a result that a navigation would lose. */
  protected readonly dirty = computed(
    () =>
      this.text() !== (this.base()?.text ?? '{}') ||
      this.pasted() !== '' ||
      this.file() !== null ||
      this.result() !== null,
  );

  protected readonly maxBytes = computed(() =>
    Number(this.sandbox.status()?.maxUploadBytes ?? 5242880),
  );
  protected readonly maxText = computed(() => this.size(this.maxBytes()));
  protected readonly inputNote = computed(() =>
    inputProblem(
      { file: this.inputMode() === 'upload' ? this.file() : null, text: this.pasted() },
      this.maxBytes(),
    ),
  );
  protected readonly canRun = computed(
    () =>
      this.sandbox.runnable() &&
      !this.running() &&
      !this.parseError() &&
      this.inputNote() === null &&
      (!this.askMachine() || this.machineName().trim() !== ''),
  );

  protected readonly versionNote = computed(() => {
    const s = this.sandbox.status();
    return s ? versionWarning(s.engineVersion, s.agentVersions) : null;
  });

  protected readonly issues = computed(() => this.result()?.issues ?? []);
  protected readonly stopped = computed(() => {
    const r = this.result();
    return r ? stoppedText(r) : null;
  });
  protected readonly terminals = computed(() => terminalLines(this.result()?.run?.terminals ?? []));
  protected readonly limit = computed(() => {
    const r = this.result();
    return r ? limitNote(r) : null;
  });
  protected readonly head = computed(() => {
    const r = this.result();
    return r ? headline(r) : '';
  });
  protected readonly rows = computed(() => resultRows(this.result() ?? {}));
  protected readonly rowsNote = computed(() =>
    truncatedNote(this.rows().rows.length, this.result()?.rowsTotal, 'matched rows'),
  );
  protected readonly flowsNote = computed(() =>
    truncatedNote(this.rows().ruleRows.length, this.result()?.ruleRowsTotal, 'flows'),
  );

  protected readonly verdicts = computed(() => {
    const l = this.result()?.lines;
    const n = (v: unknown) => Number(v ?? 0);
    return [
      { id: 'all' as const, label: 'All', count: n(l?.total) },
      { id: 'matched' as const, label: 'Matched', count: n(l?.matched) },
      { id: 'stepOnly' as const, label: 'Rule step only', count: n(l?.stepOnly) },
      { id: 'notMatched' as const, label: 'Not matched', count: n(l?.notMatched) },
      { id: 'malformed' as const, label: 'Malformed', count: n(l?.malformed) },
    ];
  });
  private readonly filteredLines = computed(() =>
    filterLines(this.result()?.lines?.lines ?? [], this.verdict(), this.lineText()),
  );
  protected readonly shownLines = computed(() => this.filteredLines().slice(0, LINES_SHOWN));
  protected readonly moreLines = computed(() => this.filteredLines().length - LINES_SHOWN);

  protected readonly ruleFlows = computed(() => {
    const r = this.rule();
    const all = this.rows().ruleRows;
    return r ? all.filter((x) => x.rule === r) : all;
  });

  protected readonly summaryKeys = computed(() => {
    const keys = new Set<string>();
    for (const s of this.result()?.run?.summary ?? [])
      Object.keys(s.group).forEach((k) => keys.add(k));
    return [...keys];
  });

  protected readonly changes = computed<ConfigChange[]>(() => {
    const b = this.base();
    const c = this.config();
    if (!b || !c) return [];
    return configDiff(JSON.parse(b.text), c);
  });

  protected readonly canSave = computed(() => {
    const s = this.saving();
    if (!s || this.parseError()) return false;
    return s.as === 'new' ? isWorkflowId(s.name) : this.changes().length > 0;
  });

  constructor() {
    void this.sandbox.check(true);
    const h = this.sandbox.take();
    if (h) {
      this.base.set({
        workflowId: h.workflowId,
        revision: h.revision,
        eTag: h.eTag,
        text: h.savedText,
      });
      this.text.set(h.text);
    }
  }

  protected beforeUnload(e: BeforeUnloadEvent): void {
    if (this.dirty()) e.preventDefault();
  }

  /** Loads another workflow's latest config as the starting point. */
  protected async startFrom(id: string): Promise<void> {
    if (!id) return;
    if (this.dirty() && !confirm('Replace the config in the sandbox? Your edits are lost.')) return;
    try {
      const rev = await this.api.invoke(getWorkflow, { workflowId: id });
      const t = JSON.stringify(rev.config, null, 2);
      this.base.set({ workflowId: id, revision: rev.revision, eTag: rev.eTag, text: t });
      this.text.set(t);
      this.result.set(null);
      this.notice.set(null);
    } catch {
      this.notice.set({ kind: 'error', text: 'The workflow could not be loaded.' });
    }
  }

  protected pick(files: FileList | null): void {
    this.file.set(files?.[0] ?? null);
  }

  protected async run(): Promise<void> {
    if (!this.canRun()) return;
    this.running.set(true);
    this.notice.set(null);
    this.openRow.set(null);
    const upload = this.inputMode() === 'upload';
    try {
      const r = await this.api.invoke(runSandbox, {
        body: {
          config: this.text(),
          machineName: this.askMachine() ? this.machineName().trim() : null,
          fileName: upload ? null : this.fileName().trim() || null,
          text: upload ? null : this.pasted(),
          file: upload ? this.file() : null,
        },
      });
      this.result.set(r);
      this.rule.set(undefined);
      if (r.status === 'ok') this.tab.set((r.lines?.lines?.length ?? 0) > 0 ? 'lines' : 'files');
    } catch (e) {
      const err = e as HttpErrorResponse;
      this.notice.set({ kind: 'error', text: runError(err) });
      if (err.status === 503) void this.sandbox.check(true);
    } finally {
      this.running.set(false);
    }
  }

  protected discard(): void {
    if (!confirm('Clear the config edits, the input and the result?')) return;
    this.text.set(this.base()?.text ?? '{}');
    this.pasted.set('');
    this.file.set(null);
    this.machineName.set('');
    this.result.set(null);
    this.notice.set(null);
    this.saving.set(null);
    this.openRow.set(null);
  }

  protected openSave(): void {
    const b = this.base();
    const id = (this.config()?.['id'] as string | undefined) ?? '';
    this.saving.set({ as: b ? 'revision' : 'new', name: b ? '' : id, busy: false });
  }

  protected saveAs(as: 'revision' | 'new'): void {
    this.saving.update((s) => (s ? { ...s, as } : s));
  }

  protected saveName(name: string): void {
    this.saving.update((s) => (s ? { ...s, name: name.trim() } : s));
  }

  protected async save(): Promise<void> {
    const s = this.saving();
    const config = this.config();
    if (!s || !config || !this.canSave()) return;
    const b = this.base();
    const workflowId = s.as === 'new' ? s.name : b!.workflowId;
    this.saving.set({ ...s, busy: true });
    try {
      const rev = await this.api.invoke(storeWorkflowConfig, {
        workflowId,
        // A revision only on top of the one loaded; a new workflow only if the id is free.
        ...(s.as === 'new' ? { 'If-None-Match': '*' } : { 'If-Match': b!.eTag }),
        body: { config: withId(config, workflowId) as JsonObject },
      });
      const t = JSON.stringify(rev.config, null, 2);
      this.base.set({ workflowId, revision: rev.revision, eTag: rev.eTag, text: t });
      this.text.set(t);
      this.saving.set(null);
      this.notice.set({
        kind: 'ok',
        text: `Saved as revision ${rev.revision} of ${workflowId}. Agents pick it up on their next sync.`,
        link: ['/settings/workflows', workflowId],
      });
    } catch (e) {
      this.saving.set({ ...s, busy: false });
      const err = e as HttpErrorResponse;
      this.notice.set({
        kind: 'error',
        text:
          err.status === 412
            ? s.as === 'new'
              ? `A workflow named ${workflowId} exists already. Pick another id, or start from it.`
              : `${workflowId} changed since you loaded it. Copy your edits, start from it again, and reapply them.`
            : err.status === 400
              ? 'The config was refused: ' + problemText(err.error)
              : err.status === 403
                ? 'Your role cannot change workflows (operator needed).'
                : 'The config could not be saved.',
      });
    }
  }

  protected open(id: string): void {
    const all = [...this.rows().rows, ...this.rows().ruleRows];
    this.openRow.set(all.find((r) => String(r.id) === id) ?? null);
  }

  protected why(l: Parameters<typeof whyNot>[0]) {
    return whyNot(l, this.result()?.lines?.conditions ?? []);
  }

  protected outcomeToken(o: string): string {
    return isOutcome(o) ? OUTCOME_TOKEN[o] : '--fg-3';
  }

  protected outcomeCount(rule: string, outcome: string): number {
    return this.rows().ruleRows.filter(
      (r) => r.rule === rule && (r.attrs as Record<string, unknown>)['outcome'] === outcome,
    ).length;
  }

  protected size(bytes: number): string {
    return bytes >= 1024 * 1024
      ? `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  protected ms(v: number | string | undefined): string {
    return formatDuration(Number(v ?? 0));
  }

  protected dur(v: number | string | null | undefined): string {
    return v === null || v === undefined ? '—' : formatDuration(v);
  }

  protected show(v: unknown): string {
    return v === null || v === undefined ? '∅' : JSON.stringify(v);
  }

  /** For the navigation guard. */
  hasUnsaved(): boolean {
    return this.dirty();
  }
}

function runError(err: HttpErrorResponse): string {
  const detail = (err.error as { detail?: string } | null)?.detail;
  switch (err.status) {
    case 400:
      return 'The request was refused: ' + problemText(err.error);
    case 403:
      return 'The sandbox is for operators. Your role cannot run it.';
    case 413:
      return detail ? `Too large: ${detail}.` : 'The input is too large.';
    case 429:
      return detail ? `Slow down: ${detail}.` : 'Too many runs; wait a minute.';
    case 503:
      return detail ? `The sandbox cannot run: ${detail}.` : 'The sandbox cannot run now.';
    default:
      return 'The run could not be started.';
  }
}

function problemText(error: unknown): string {
  const e = error as { errors?: Record<string, string[]>; detail?: string; title?: string } | null;
  if (e?.errors)
    return Object.entries(e.errors)
      .map(([k, v]) => `${k}: ${v.join(', ')}`)
      .join('; ');
  return e?.detail ?? e?.title ?? 'invalid';
}
