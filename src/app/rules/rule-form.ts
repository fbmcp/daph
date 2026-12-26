// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { KEPT, type RuleDraft, type StepDraft } from './rule-draft';
import type { RuleTask } from './rule-editor';
import { RuleFormBloc } from './rule-form.bloc';

/**
 * Adds or changes a rule: a question the dashboard answers from then on. Written as sentences with lists to pick from,
 * tried on real data before it is saved.
 */
@Component({
  selector: 'app-rule-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RuleFormBloc],
  imports: [A11yModule],
  host: { '(document:keydown.escape)': "bloc.add({ type: 'closed' })" },
  template: `
    <div class="backdrop fade-in"></div>
    <section
      class="dialog fade-in"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rule-form-title"
      cdkTrapFocus
      cdkTrapFocusAutoCapture
    >
      <header class="head">
        <h2 id="rule-form-title">
          {{ bloc.editing() || task().edit ? 'Change rule' : 'Add rule' }}
        </h2>
        <button
          type="button"
          class="btn ghost"
          aria-label="Close"
          (click)="bloc.add({ type: 'closed' })"
        >
          ✕
        </button>
      </header>

      @if (bloc.state().saved) {
        <div class="body">
          <p>
            Saved. This rule is checked while files are read, so it shows results after the next
            files arrive. To cover the past, start a run of this workflow over the earlier files in
            Settings, Runs.
          </p>
          @if (!bloc.fields()?.dataset?.dedupe) {
            <p class="muted">
              This data also counts a line again when it is read again, so its totals would grow.
            </p>
          }
        </div>
        <footer class="foot">
          <span></span>
          <button type="button" class="btn primary" (click)="bloc.add({ type: 'closed' })">
            Done
          </button>
        </footer>
      } @else {
        <div class="body">
          @if (bloc.configRead.error()) {
            <div class="error-box">The workflow could not be read. Try again later.</div>
          }
          @if (bloc.draft(); as d) {
            <fieldset>
              <legend>What to look for</legend>
              @if (!bloc.editing() && bloc.kinds().length > 1) {
                <div class="kinds" role="radiogroup" aria-label="Kind of rule">
                  <button
                    type="button"
                    role="radio"
                    class="kind"
                    [attr.aria-checked]="d.kind === 'condition'"
                    [class.on]="d.kind === 'condition'"
                    (click)="bloc.add({ type: 'kindPicked', kind: 'condition' })"
                  >
                    <strong>A value outside its limits</strong>
                    <span class="muted"
                      >Such as occupancy under 40%. Covers past data at once.</span
                    >
                  </button>
                  <button
                    type="button"
                    role="radio"
                    class="kind"
                    [attr.aria-checked]="d.kind === 'event'"
                    [class.on]="d.kind === 'event'"
                    (click)="bloc.add({ type: 'kindPicked', kind: 'event' })"
                  >
                    <strong>The time between two events</strong>
                    <span class="muted"
                      >Such as out of service until back. Checked while files are read.</span
                    >
                  </button>
                </div>
              }
              @if (bloc.dataOptions().length > 1) {
                <label class="line">
                  <span>In</span>
                  <select
                    class="input"
                    aria-label="Data"
                    [disabled]="bloc.editing()"
                    (change)="
                      bloc.add({ type: 'workflowPicked', workflow: $any($event.target).value })
                    "
                  >
                    @for (o of bloc.dataOptions(); track o.id) {
                      <option [value]="o.id" [selected]="o.id === d.workflow">{{ o.name }}</option>
                    }
                  </select>
                </label>
              }

              @if (bloc.fields(); as f) {
                @if (d.kind === 'condition') {
                  <div class="line">
                    <span>When the</span>
                    <select
                      class="input"
                      aria-label="How the value is worked out"
                      (change)="set({ agg: $any($event.target).value })"
                    >
                      @for (a of aggs; track a.id) {
                        <option [value]="a.id" [selected]="a.id === d.agg">{{ a.label }}</option>
                      }
                    </select>
                    @if (d.agg !== 'count') {
                      <select
                        class="input"
                        aria-label="Value to watch"
                        (change)="set({ field: $any($event.target).value })"
                      >
                        <option value="" [selected]="!d.field">choose a value…</option>
                        @for (o of f.measures; track o.id) {
                          <option [value]="o.id" [selected]="o.id === d.field">
                            {{ o.label }}
                          </option>
                        }
                      </select>
                    }
                    <span>of a</span>
                    <select
                      class="input"
                      aria-label="Per hour, day or month"
                      (change)="set({ bucket: $any($event.target).value })"
                    >
                      @for (b of ['hour', 'day', 'month']; track b) {
                        <option [value]="b" [selected]="b === d.bucket">{{ b }}</option>
                      }
                    </select>
                  </div>
                  <div class="line">
                    <span>is</span>
                    <select
                      class="input"
                      aria-label="Below or above"
                      (change)="set({ op: $any($event.target).value })"
                    >
                      <option value="below" [selected]="d.op === 'below'">below</option>
                      <option value="above" [selected]="d.op === 'above'">above</option>
                    </select>
                    <input
                      class="input num"
                      inputmode="decimal"
                      aria-label="Limit"
                      [value]="d.value"
                      (input)="set({ value: $any($event.target).value })"
                    />
                    @if (bloc.percent()) {
                      <span>%</span>
                    }
                    <select
                      class="input"
                      aria-label="What the limit is compared with"
                      (change)="set({ compareTo: $any($event.target).value })"
                    >
                      <option value="fixed" [selected]="d.compareTo === 'fixed'">
                        (a fixed limit)
                      </option>
                      <option value="usual" [selected]="d.compareTo === 'usual'">
                        of what is usual
                      </option>
                      <option value="lastYear" [selected]="d.compareTo === 'lastYear'">
                        of the same dates last year
                      </option>
                    </select>
                  </div>
                  <div class="line">
                    <span>until it is {{ d.op === 'below' ? 'above' : 'below' }}</span>
                    <input
                      class="input num"
                      inputmode="decimal"
                      aria-label="Where it ends"
                      placeholder="same limit"
                      [value]="d.endValue"
                      (input)="set({ endValue: $any($event.target).value })"
                    />
                    @if (bloc.endPercent()) {
                      <span>%</span>
                    }
                  </div>
                  <div class="line">
                    <span>separately for each</span>
                    <select
                      class="input"
                      aria-label="Separately for each"
                      (change)="set({ by: $any($event.target).value })"
                    >
                      <option value="" [selected]="!d.by">(everything together)</option>
                      @for (o of f.groups; track o.id) {
                        <option [value]="o.id" [selected]="o.id === d.by">{{ o.label }}</option>
                      }
                    </select>
                    <span>lasting at least</span>
                    <input
                      class="input num"
                      inputmode="numeric"
                      aria-label="Shortest length"
                      [value]="d.minBuckets"
                      (input)="set({ minBuckets: $any($event.target).value })"
                    />
                    <span>{{ d.minBuckets === '1' ? d.bucket : d.bucket + 's' }}</span>
                  </div>
                  @for (w of wheres(d); track w.field) {
                    <div class="line">
                      <span>only where {{ w.label }} is {{ w.value }}</span>
                      <button type="button" class="text-btn" (click)="dropWhere(d, w.field)">
                        Remove
                      </button>
                    </div>
                  }
                } @else {
                  @if (d.keepSteps) {
                    <p class="muted">
                      This rule has several conditions per step, so its steps stay as they are. They
                      can be changed in the workflow's settings.
                    </p>
                  } @else {
                    @for (s of steps; track s.key) {
                      <div class="line">
                        <span>{{ s.text }}</span>
                        <select
                          class="input"
                          [attr.aria-label]="s.text + ': where to look'"
                          (change)="setStep(d, s.key, { field: $any($event.target).value })"
                        >
                          <option value="" [selected]="!d[s.key].field">the whole line</option>
                          @for (o of f.events; track o.id) {
                            <option [value]="o.id" [selected]="o.id === d[s.key].field">
                              {{ o.label }}
                            </option>
                          }
                        </select>
                        <select
                          class="input"
                          [attr.aria-label]="s.text + ': how it is compared'"
                          (change)="setStep(d, s.key, { op: $any($event.target).value })"
                        >
                          <option value="contains" [selected]="d[s.key].op === 'contains'">
                            contains
                          </option>
                          <option value="equals" [selected]="d[s.key].op === 'equals'">is</option>
                          <option value="prefix" [selected]="d[s.key].op === 'prefix'">
                            starts with
                          </option>
                        </select>
                        <input
                          class="input grow"
                          [attr.aria-label]="s.text + ': text'"
                          [value]="d[s.key].text"
                          (input)="setStep(d, s.key, { text: $any($event.target).value })"
                        />
                      </div>
                    }
                  }
                  @if (d.follow !== KEPT) {
                    <label class="line">
                      <span>separately for each</span>
                      <select class="input" (change)="set({ follow: $any($event.target).value })">
                        @for (o of f.follow; track o.id) {
                          <option [value]="o.id" [selected]="o.id === d.follow">
                            {{ o.label }}
                          </option>
                        }
                      </select>
                    </label>
                  }
                  <div class="line">
                    <span>It should end within</span>
                    <input
                      class="input num"
                      inputmode="decimal"
                      aria-label="Time limit"
                      placeholder="no limit"
                      [value]="d.within"
                      (input)="set({ within: $any($event.target).value })"
                    />
                    <select
                      class="input"
                      aria-label="Unit of the time limit"
                      (change)="set({ withinUnit: $any($event.target).value })"
                    >
                      @for (u of units; track u.id) {
                        <option [value]="u.id" [selected]="u.id === d.withinUnit">
                          {{ u.label }}
                        </option>
                      }
                    </select>
                  </div>
                  <div class="line">
                    <span>Leave out anything shorter than</span>
                    <input
                      class="input num"
                      inputmode="decimal"
                      aria-label="Shortest length"
                      placeholder="none"
                      [value]="d.minLength"
                      (input)="set({ minLength: $any($event.target).value })"
                    />
                    <select
                      class="input"
                      aria-label="Unit of the shortest length"
                      (change)="set({ minLengthUnit: $any($event.target).value })"
                    >
                      @for (u of units; track u.id) {
                        <option [value]="u.id" [selected]="u.id === d.minLengthUnit">
                          {{ u.label }}
                        </option>
                      }
                    </select>
                  </div>
                  <label class="line">
                    <span>If it starts again before it ended,</span>
                    <select class="input" (change)="set({ onRestart: $any($event.target).value })">
                      <option value="ignore" [selected]="d.onRestart === 'ignore'">
                        keep counting from the first start
                      </option>
                      <option value="restart" [selected]="d.onRestart === 'restart'">
                        begin again from there
                      </option>
                      @if (d.onRestart === 'parallel') {
                        <option value="parallel" selected>count both</option>
                      }
                    </select>
                  </label>
                }
              } @else if (!bloc.configRead.error()) {
                <div class="skeleton" style="height: 120px"></div>
              }
            </fieldset>

            <fieldset>
              <legend>How it reads on the dashboard</legend>
              <label class="field">
                <span>Question</span>
                <input
                  class="input"
                  maxlength="120"
                  [placeholder]="
                    d.kind === 'condition' ? 'When were we quiet?' : 'When was it out of service?'
                  "
                  [value]="d.question"
                  (input)="set({ question: $any($event.target).value })"
                />
              </label>
              <label class="field">
                <span>Explanation <span class="faint">(optional)</span></span>
                <input
                  class="input"
                  [value]="d.description"
                  (input)="set({ description: $any($event.target).value })"
                />
              </label>
              <div class="two">
                <label class="field">
                  <span>One is called</span>
                  <input
                    class="input"
                    maxlength="40"
                    [placeholder]="d.kind === 'condition' ? 'quiet period' : 'outage'"
                    [value]="d.caseOne"
                    (input)="set({ caseOne: $any($event.target).value })"
                  />
                </label>
                <label class="field">
                  <span>Several are called</span>
                  <input
                    class="input"
                    maxlength="40"
                    [placeholder]="d.kind === 'condition' ? 'quiet periods' : 'outages'"
                    [value]="d.caseMany"
                    (input)="set({ caseMany: $any($event.target).value })"
                  />
                </label>
              </div>
              <div class="two">
                <label class="field">
                  <span>{{
                    d.kind === 'condition' ? 'Label for each period' : 'When it ended, call it'
                  }}</span>
                  <input
                    class="input"
                    maxlength="60"
                    [placeholder]="d.kind === 'condition' ? 'Quiet' : 'Out of service'"
                    [value]="d.completedLabel"
                    (input)="set({ completedLabel: $any($event.target).value })"
                  />
                </label>
                <label class="field">
                  <span>That is</span>
                  <select
                    class="input"
                    (change)="set({ completedTone: $any($event.target).value })"
                  >
                    @for (t of tones; track t.id) {
                      <option [value]="t.id" [selected]="t.id === d.completedTone">
                        {{ t.label }}
                      </option>
                    }
                  </select>
                </label>
                @if (d.kind === 'event' && d.within.trim()) {
                  <label class="field">
                    <span>When it did not end in time, call it</span>
                    <input
                      class="input"
                      maxlength="60"
                      placeholder="Did not end in time"
                      [value]="d.lateLabel"
                      (input)="set({ lateLabel: $any($event.target).value })"
                    />
                  </label>
                  <label class="field">
                    <span>That is</span>
                    <select class="input" (change)="set({ lateTone: $any($event.target).value })">
                      @for (t of tones; track t.id) {
                        <option [value]="t.id" [selected]="t.id === d.lateTone">
                          {{ t.label }}
                        </option>
                      }
                    </select>
                  </label>
                }
                @if (bloc.fields(); as f) {
                  @if (d.kind === 'condition') {
                    <label class="field">
                      <span>Number to add up for each period</span>
                      <select
                        class="input"
                        (change)="set({ impactField: $any($event.target).value })"
                      >
                        <option value="" [selected]="!d.impactField">none</option>
                        @for (o of f.amounts; track o.id) {
                          <option [value]="o.id" [selected]="o.id === d.impactField">
                            {{ o.label }}
                          </option>
                        }
                      </select>
                    </label>
                  } @else {
                    <label class="field">
                      <span>Group the results by</span>
                      <select class="input" (change)="set({ splitBy: $any($event.target).value })">
                        <option value="" [selected]="!d.splitBy">nothing</option>
                        <option value="terminal" [selected]="d.splitBy === 'terminal'">
                          {{ f.follow[0]!.label }}
                        </option>
                        @for (o of f.events; track o.id) {
                          <option [value]="o.id" [selected]="o.id === d.splitBy">
                            {{ o.label }}
                          </option>
                        }
                      </select>
                    </label>
                    @if (f.amounts.length) {
                      <label class="field">
                        <span>Compare a number at the start and at the end</span>
                        <select class="input" (change)="set({ change: $any($event.target).value })">
                          <option value="" [selected]="!d.change">none</option>
                          @for (o of f.amounts; track o.id) {
                            <option [value]="o.id" [selected]="o.id === d.change">
                              {{ o.label }}
                            </option>
                          }
                        </select>
                      </label>
                    }
                  }
                }
                <label class="field">
                  <span>Drawn as</span>
                  <select class="input" (change)="set({ layout: $any($event.target).value })">
                    <option value="" [selected]="!d.layout">choose for me</option>
                    <option value="periods" [selected]="d.layout === 'periods'">
                      periods on a time line
                    </option>
                    @if (d.kind === 'event') {
                      <option value="groups" [selected]="d.layout === 'groups'">
                        results by group
                      </option>
                    }
                    <option value="trend" [selected]="d.layout === 'trend'">
                      change over time
                    </option>
                    @if (d.kind === 'event' && d.change) {
                      <option value="change" [selected]="d.layout === 'change'">
                        before and after
                      </option>
                    }
                  </select>
                </label>
                <label class="field">
                  <span>On the dashboard</span>
                  <select class="input" (change)="set({ show: $any($event.target).value })">
                    <option value="always" [selected]="d.show === 'always'">always</option>
                    <option value="problems" [selected]="d.show === 'problems'">
                      only when there is a problem
                    </option>
                    <option value="never" [selected]="d.show === 'never'">hidden</option>
                  </select>
                </label>
              </div>
            </fieldset>

            <fieldset>
              <legend>Alerting</legend>
              <label class="check">
                <input
                  type="checkbox"
                  [checked]="d.alertEnabled"
                  (change)="set({ alertEnabled: $any($event.target).checked })"
                />
                <span>Alert on this rule (evaluated continuously on the server)</span>
              </label>
              @if (d.alertEnabled) {
                <div class="two">
                  <label class="field">
                    <span>Severity</span>
                    <select
                      class="input"
                      (change)="set({ alertSeverity: $any($event.target).value })"
                    >
                      <option value="critical" [selected]="d.alertSeverity === 'critical'">
                        Critical
                      </option>
                      <option value="warning" [selected]="d.alertSeverity === 'warning'">
                        Warning
                      </option>
                      <option value="info" [selected]="d.alertSeverity === 'info'">Info</option>
                    </select>
                  </label>
                  <label class="field">
                    <span>Pending duration (minutes)</span>
                    <input
                      class="input"
                      type="number"
                      min="0"
                      [value]="d.alertForMinutes"
                      (input)="set({ alertForMinutes: $any($event.target).value })"
                    />
                  </label>
                  <label class="field">
                    <span>Recovery window (minutes)</span>
                    <input
                      class="input"
                      type="number"
                      min="0"
                      [value]="d.alertRecoveryMinutes"
                      (input)="set({ alertRecoveryMinutes: $any($event.target).value })"
                    />
                  </label>
                  <label class="check">
                    <input
                      type="checkbox"
                      [checked]="d.alertAutoIncident"
                      (change)="set({ alertAutoIncident: $any($event.target).checked })"
                    />
                    <span>Auto-create incident when firing</span>
                  </label>
                </div>
              }
            </fieldset>

            <fieldset>
              <legend>Try it</legend>
              @if (d.kind === 'event') {
                @if (bloc.sandboxReady()) {
                  <div class="line">
                    <input
                      type="file"
                      aria-label="Sample file"
                      (change)="
                        bloc.add({
                          type: 'filePicked',
                          file: $any($event.target).files?.[0] ?? null,
                        })
                      "
                    />
                    @if (bloc.asksMachine()) {
                      <input
                        class="input"
                        placeholder="Machine name"
                        aria-label="Machine name"
                        [value]="bloc.state().machine"
                        (input)="
                          bloc.add({ type: 'machineTyped', name: $any($event.target).value })
                        "
                      />
                    }
                  </div>
                  <p class="muted">Use a file this workflow normally reads. It is not stored.</p>
                } @else {
                  <p class="muted">
                    Trying it on a sample file needs the sandbox, which cannot run on this server.
                  </p>
                }
              }
              <div class="line">
                <button
                  type="button"
                  class="btn"
                  [disabled]="!bloc.canPreview()"
                  (click)="bloc.add({ type: 'previewPressed' })"
                >
                  {{
                    bloc.state().busy === 'preview'
                      ? 'Looking…'
                      : d.kind === 'condition'
                        ? 'Try it on the stored data'
                        : 'Try it on this file'
                  }}
                </button>
              </div>
              @if (bloc.state().found; as found) {
                <div class="found" role="status">
                  <p>{{ found.sentence }}</p>
                  @if (found.cases.length) {
                    <ul>
                      @for (c of found.cases; track $index) {
                        <li class="data">
                          {{ c.start }} · {{ c.group ? c.group + ' · ' : '' }}{{ c.length }}
                          {{ c.impact ? ' · ' + c.impact : '' }}
                        </li>
                      }
                    </ul>
                  }
                </div>
              }
            </fieldset>
          } @else if (!bloc.state().error) {
            <div class="skeleton" style="height: 240px"></div>
          }
          @if (bloc.state().error; as e) {
            <div class="error-box" role="alert">{{ e }}</div>
          }
        </div>

        <footer class="foot">
          @if (bloc.editing()) {
            @if (bloc.state().asksDelete) {
              <span class="ask">
                Delete this rule for everyone?
                <button
                  type="button"
                  class="btn small danger"
                  [disabled]="!!bloc.state().busy"
                  (click)="bloc.add({ type: 'deleteConfirmed' })"
                >
                  Delete
                </button>
                <button
                  type="button"
                  class="btn small ghost"
                  (click)="bloc.add({ type: 'deletePressed' })"
                >
                  Keep
                </button>
              </span>
            } @else {
              <button type="button" class="btn ghost" (click)="bloc.add({ type: 'deletePressed' })">
                Delete rule…
              </button>
            }
          } @else {
            <span class="muted">Everyone who opens this dashboard will see it.</span>
          }
          <span class="save">
            @if (bloc.problem(); as p) {
              <span class="muted">{{ p }}</span>
            }
            <button
              type="button"
              class="btn primary"
              [disabled]="!!bloc.problem() || !!bloc.state().busy || !bloc.draft()"
              (click)="bloc.add({ type: 'savePressed' })"
            >
              {{ bloc.state().busy === 'save' ? 'Saving…' : 'Save rule' }}
            </button>
          </span>
        </footer>
      }
    </section>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: rgb(0 0 0 / 45%);
    }
    .dialog {
      position: fixed;
      z-index: 51;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      display: flex;
      flex-direction: column;
      width: min(760px, calc(100vw - 2 * var(--sp-4)));
      max-height: calc(100vh - 2 * var(--sp-5));
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      animation: none;
    }
    .head,
    .foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-4);
      flex-wrap: wrap;
      padding: var(--sp-4) var(--sp-5);
    }
    .head {
      border-bottom: 1px solid var(--line);
    }
    .foot {
      border-top: 1px solid var(--line);
      font-size: var(--fs-sm);
    }
    .save,
    .ask {
      display: flex;
      align-items: center;
      gap: var(--sp-3);
    }
    .body {
      display: flex;
      flex-direction: column;
      gap: var(--sp-6);
      padding: var(--sp-5);
      overflow: auto;
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      min-width: 0;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      padding: 0;
      margin-bottom: var(--sp-3);
      font-size: var(--fs-md);
      font-weight: var(--fw-semibold);
    }
    .kinds,
    .two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-3) var(--sp-4);
    }
    .kind {
      display: flex;
      flex-direction: column;
      gap: var(--sp-1);
      padding: var(--sp-3) var(--sp-4);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: none;
      color: inherit;
      text-align: left;
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .kind.on {
      border-color: var(--fg);
      background: var(--surface-2);
    }
    .line {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--sp-2);
    }
    .num {
      width: 7.5em;
    }
    .grow {
      flex: 1;
      min-width: 160px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: var(--sp-1);
      font-size: var(--fs-sm);
    }
    .field .input {
      width: 100%;
    }
    p {
      margin: 0;
    }
    .found {
      padding: var(--sp-3) var(--sp-4);
      border-radius: var(--r-md);
      background: var(--surface-2);
    }
    .found ul {
      margin: var(--sp-2) 0 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-sm);
    }
    @media (max-width: 640px) {
      .kinds,
      .two {
        grid-template-columns: minmax(0, 1fr);
      }
    }
  `,
})
export class RuleForm implements OnChanges {
  protected readonly bloc = inject(RuleFormBloc);

  readonly workspace = input.required<WorkspaceDef>();
  readonly task = input.required<RuleTask>();
  private shown: RuleTask | null = null;

  protected readonly KEPT = KEPT;
  protected readonly aggs = [
    { id: 'avg', label: 'average' },
    { id: 'sum', label: 'total' },
    { id: 'min', label: 'lowest' },
    { id: 'max', label: 'highest' },
    { id: 'count', label: 'number of records' },
  ];
  protected readonly units = [
    { id: 'm', label: 'minutes' },
    { id: 'h', label: 'hours' },
    { id: 'd', label: 'days' },
  ];
  protected readonly tones = [
    { id: 'bad', label: 'a problem' },
    { id: 'good', label: 'good' },
    { id: 'neutral', label: 'neither' },
  ];
  protected readonly steps = [
    { key: 'start', text: 'It starts when' },
    { key: 'finish', text: 'It ends when' },
  ] as const;

  /** A refresh of the workspace behind the form must not empty it, so only a new task opens it again. */
  ngOnChanges(): void {
    if (this.shown === this.task()) return;
    this.shown = this.task();
    this.bloc.add({ type: 'opened', workspace: this.workspace(), task: this.task() });
  }

  protected set(patch: Partial<RuleDraft>): void {
    this.bloc.add({ type: 'changed', patch });
  }

  protected setStep(d: RuleDraft, key: 'start' | 'finish', patch: Partial<StepDraft>): void {
    this.set({ [key]: { ...d[key], ...patch } });
  }

  protected wheres(d: RuleDraft) {
    const label = (field: string) =>
      this.bloc.fields()?.groups.find((o) => o.id === field)?.label ?? field;
    return Object.entries(d.where).map(([field, value]) => ({ field, value, label: label(field) }));
  }

  protected dropWhere(d: RuleDraft, field: string): void {
    const { [field]: _, ...where } = d.where;
    this.set({ where });
  }
}
