// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { RowDrawer } from '../graphs/row-drawer';
import { RowsTable } from '../graphs/rows-table';
import { formatDuration, OUTCOME_LABEL, OUTCOME_TOKEN, isOutcome } from '../graphs/rules';
import { ConfigEditor } from '../settings/config-editor';
import { SegPill } from '../ui/seg-pill';
import { VERDICT_TEXT, whyNot, suggestedDecimal, withDecimal } from './sandbox-model';
import { SandboxEvent, SandboxPageBloc, SaveAs, sizeText, Tab } from './sandbox-page.bloc';
import { SandboxService } from './sandbox-service';
import { cap, WORDS } from '../core/words';

/**
 * The workflow sandbox: run a config on a pasted sample or an uploaded file through
 * fbmcp-w's real pipeline on the server, see what it would extract, match and count, and why a line did not
 * match. Nothing is stored; the config is saved only through "Save".
 */
@Component({
  selector: 'app-sandbox-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SandboxPageBloc],
  imports: [ConfigEditor, RowsTable, RowDrawer, RouterLink, SegPill],
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
  template: `
    <div class="head">
      <div>
        <h2>{{ cap(words.sandbox) }}</h2>
        <p class="muted sub">
          Try a config on a sample file. It runs on the server; nothing is stored, and a refresh
          clears the page.
        </p>
      </div>
      <div class="actions">
        <button class="btn ghost" [disabled]="!dirty()" (click)="discard()">Discard</button>
        <button
          class="btn primary"
          [disabled]="!!parseError() || !sandbox.visible()"
          (click)="openSave()"
        >
          {{ base() ? 'Save…' : 'Save as ' + words.workflow + '…' }}
        </button>
      </div>
    </div>

    @if (sandbox.permitted() === false) {
      <div class="error-box note">This is for operators. Your role cannot run it.</div>
    } @else if (sandbox.statusFailed()) {
      <div class="error-box note">The server did not say whether this can run.</div>
    } @else if (sandbox.status(); as st) {
      @if (!st.available) {
        <div class="note warn">This cannot run: {{ st.reason }}.</div>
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
          <button class="btn ghost small" (click)="closeSave()">Cancel</button>
        </div>
        <div class="save-body">
          @if (base(); as b) {
            <div class="seg" appSegPill role="group" aria-label="Save as">
              <button [class.on]="s.as === 'revision'" (click)="saveAs('revision')">
                New revision of {{ b.workflowId }}
              </button>
              <button [class.on]="s.as === 'new'" (click)="saveAs('new')">
                New {{ words.workflow }}
              </button>
            </div>
          }
          @if (s.as === 'new') {
            <label class="field">
              <span class="muted">{{ cap(words.workflow) }} id</span>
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
          [text]="text()"
          (textChange)="edit({ text: $event })"
          height="440px"
          [status]="base() ? 'From ' + base()!.workflowId + ' r' + base()!.revision : 'Not saved'"
        >
          <div class="start">
            <label>
              <span class="muted">Start from</span>
              <select (change)="startFrom($any($event.target).value)">
                <option value="">{{ base()?.workflowId ?? '—' }}</option>
                @for (w of workflows.value() ?? []; track w.id) {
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
            <button [class.on]="inputMode() === 'paste'" (click)="edit({ inputMode: 'paste' })">
              Paste
            </button>
            <button [class.on]="inputMode() === 'upload'" (click)="edit({ inputMode: 'upload' })">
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
              (input)="edit({ pasted: $any($event.target).value })"
            ></textarea>
            <label class="field inline">
              <span class="muted">File name</span>
              <input
                class="mono"
                [value]="fileName()"
                (input)="edit({ fileName: $any($event.target).value })"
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
                <span class="muted"
                  >Choose any file: a log, CSV or Excel workbook, or a ZIP/CAB archive, nested or
                  gzipped</span
                >
              }
            </label>
          }
          @if (askMachine()) {
            <label class="field inline">
              <span class="muted">Machine name</span>
              <input
                class="mono"
                [value]="machineName()"
                (input)="edit({ machineName: $any($event.target).value })"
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
                <button role="tab" [class.on]="tab() === t.id" (click)="edit({ tab: t.id })">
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
                  <div class="note warn">
                    {{ w }}
                    @if (suggestedDecimal(w); as mark) {
                      <button class="btn" (click)="useDecimal(mark)">
                        Use decimal {{ mark === ',' ? 'comma' : 'point' }}
                      </button>
                    }
                  </div>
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
                    <button [class.on]="verdict() === v.id" (click)="edit({ verdict: v.id })">
                      {{ v.label }} <span class="faint">{{ v.count }}</span>
                    </button>
                  }
                </div>
                <input
                  class="search"
                  placeholder="Find text"
                  [value]="lineText()"
                  (input)="edit({ lineText: $any($event.target).value })"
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
                      <div class="mono text">
                        {{ l.text }}
                        @if (l.textTruncated) {
                          <span class="faint">…</span>
                        }
                      </div>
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
                      <th class="num">Cases</th>
                      @for (o of outcomes; track o) {
                        <th class="num">{{ outcomeLabel[o] }}</th>
                      }
                      <th class="num">Dropped</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (c of r.run?.rules?.rules ?? []; track c.name) {
                      <tr
                        class="clickable"
                        [class.on]="rule() === c.name"
                        (click)="edit({ rule: rule() === c.name ? undefined : c.name })"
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
                        <th class="num">Cases</th>
                        <th class="num">Middle length</th>
                        <th class="num">Slowest 5%</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (s of r.run?.rules?.summary ?? []; track $index) {
                        <tr>
                          <td class="mono">{{ s.rule }}</td>
                          <td>{{ outcomeText(s.outcome) }}</td>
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
      <app-row-drawer [given]="row" (closed)="edit({ openRow: null })" />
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-sm);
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
      font-size: var(--fs-sm);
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
      font-size: var(--fs-sm);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-sm);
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
      font-size: var(--fs-sm);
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
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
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
      font-size: var(--fs-sm);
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
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  private readonly bloc = inject(SandboxPageBloc);
  protected readonly sandbox = inject(SandboxService);

  protected readonly tabs: { id: Tab; label: string }[] = [
    { id: 'files', label: 'Files' },
    { id: 'lines', label: 'Lines' },
    { id: 'matches', label: 'Records' },
    { id: 'rules', label: 'Rules' },
    { id: 'summary', label: 'Summary' },
  ];
  protected readonly outcomes = ['completed', 'failed', 'timeout', 'abandoned', 'open'] as const;
  protected readonly outcomeLabel = OUTCOME_LABEL;
  protected readonly verdictText = VERDICT_TEXT;

  protected outcomeText(o: string): string {
    return isOutcome(o) ? OUTCOME_LABEL[o] : o;
  }

  protected readonly text = this.bloc.text;
  protected readonly base = this.bloc.base;
  protected readonly inputMode = this.bloc.inputMode;
  protected readonly pasted = this.bloc.pasted;
  protected readonly fileName = this.bloc.fileName;
  protected readonly file = this.bloc.file;
  protected readonly machineName = this.bloc.machineName;
  protected readonly running = this.bloc.running;
  protected readonly result = this.bloc.result;
  protected readonly notice = this.bloc.notice;
  protected readonly saving = this.bloc.saving;
  protected readonly tab = this.bloc.tab;
  protected readonly verdict = this.bloc.verdict;
  protected readonly lineText = this.bloc.lineText;
  protected readonly rule = this.bloc.rule;
  protected readonly openRow = this.bloc.openRow;
  protected readonly workflows = this.bloc.workflows;
  protected readonly parseError = this.bloc.parseError;
  protected readonly askMachine = this.bloc.askMachine;
  protected readonly dirty = this.bloc.dirty;
  protected readonly maxBytes = this.bloc.maxBytes;
  protected readonly maxText = this.bloc.maxText;
  protected readonly inputNote = this.bloc.inputNote;
  protected readonly canRun = this.bloc.canRun;
  protected readonly versionNote = this.bloc.versionNote;
  protected readonly issues = this.bloc.issues;
  protected readonly stopped = this.bloc.stopped;
  protected readonly terminals = this.bloc.terminals;
  protected readonly limit = this.bloc.limit;
  protected readonly head = this.bloc.head;
  protected readonly rows = this.bloc.rows;
  protected readonly rowsNote = this.bloc.rowsNote;
  protected readonly flowsNote = this.bloc.flowsNote;
  protected readonly verdicts = this.bloc.verdicts;
  protected readonly shownLines = this.bloc.shownLines;
  protected readonly moreLines = this.bloc.moreLines;
  protected readonly ruleFlows = this.bloc.ruleFlows;
  protected readonly summaryKeys = this.bloc.summaryKeys;
  protected readonly changes = this.bloc.changes;
  protected readonly canSave = this.bloc.canSave;

  constructor() {
    this.bloc.add({ type: 'opened', handoff: this.sandbox.take() });
  }

  protected beforeUnload(e: BeforeUnloadEvent): void {
    if (this.dirty()) e.preventDefault();
  }

  protected readonly suggestedDecimal = suggestedDecimal;

  protected useDecimal(mark: '.' | ','): void {
    this.edit({ text: withDecimal(this.text(), mark) });
  }

  protected edit(edit: Extract<SandboxEvent, { type: 'edited' }>['edit']): void {
    this.bloc.add({ type: 'edited', edit });
  }

  protected startFrom(workflowId: string): void {
    if (!workflowId) return;
    if (this.dirty() && !confirm('Replace the config in the sandbox? Your edits are lost.')) return;
    this.bloc.add({ type: 'startPicked', workflowId });
  }

  protected pick(files: FileList | null): void {
    this.edit({ file: files?.[0] ?? null });
  }

  protected run(): void {
    this.bloc.add({ type: 'runPressed' });
  }

  protected discard(): void {
    if (confirm('Clear the config edits, the input and the result?'))
      this.bloc.add({ type: 'discarded' });
  }

  protected openSave(): void {
    this.bloc.add({ type: 'saveOpened' });
  }

  protected closeSave(): void {
    this.bloc.add({ type: 'saveClosed' });
  }

  protected saveAs(as: SaveAs): void {
    this.bloc.add({ type: 'saveAsPicked', as });
  }

  protected saveName(name: string): void {
    this.bloc.add({ type: 'nameTyped', name });
  }

  protected save(): void {
    this.bloc.add({ type: 'savePressed' });
  }

  protected open(id: string): void {
    const all = [...this.rows().rows, ...this.rows().ruleRows];
    this.edit({ openRow: all.find((r) => String(r.id) === id) ?? null });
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
    return sizeText(bytes);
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
