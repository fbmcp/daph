// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { TimeChart } from '../../charts/time-chart';
import type { Rule } from '../../data/models/rules';
import type { DrillRange } from './drill-context';
import { RuleSectionBloc } from './rule-section.bloc';
import { visibleOutcomes } from './rule-view';

/**
 * One rule on a dashboard: its question, the answer for the period, and a drawing the rule's config picks: periods on a
 * time line, results by group, how often over time, or before and after. The cases behind it open below.
 */
@Component({
  selector: 'app-rule-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RuleSectionBloc],
  imports: [TimeChart],
  template: `
    @if (bloc.visible()) {
      <section class="block" [attr.aria-label]="rule().display.question">
        <header class="block-head">
          <div>
            <span class="eyebrow">{{ eyebrow() }}</span>
            <h2>{{ rule().display.question }}</h2>
            @if (bloc.failed()) {
              <p class="muted sub">This could not be loaded. Try again later.</p>
            } @else if (bloc.sentence()) {
              <p class="answer-line">{{ bloc.sentence() }}</p>
            }
            @if (rule().description; as text) {
              <p class="muted sub">{{ text }}</p>
            }
            @if (bloc.ignored().length) {
              <p class="muted sub">Not narrowed by {{ bloc.ignored().join(', ') }}.</p>
            }
          </div>
          <div class="actions">
            <ng-content />
            @if (bloc.hasCases()) {
              <button
                type="button"
                class="btn"
                [attr.aria-expanded]="bloc.casesOpen()"
                (click)="bloc.add({ type: 'casesToggled' })"
              >
                {{ bloc.casesOpen() ? 'Hide' : 'Show' }} {{ rule().display.caseMany }}
              </button>
            }
          </div>
        </header>

        @if (bloc.hasCases()) {
          <div class="surface" [class.dim]="bloc.loading()">
            @switch (bloc.layout()) {
              @case ('periods') {
                <div class="lanes">
                  @for (lane of bloc.lanes(); track lane.name) {
                    <div class="lane">
                      <span class="name" [title]="lane.name">{{ lane.name }}</span>
                      <div class="track">
                        @for (m of lane.marks; track $index) {
                          <button
                            type="button"
                            class="mark"
                            [style.left.%]="m.left"
                            [style.width.%]="m.width"
                            [style.background]="'var(' + m.token + ')'"
                            [title]="m.title"
                            [attr.aria-label]="lane.name + ', ' + m.title"
                            (click)="bloc.add({ type: 'casePicked', item: m.item })"
                          ></button>
                        }
                      </div>
                      <span class="note data">{{ lane.note }}</span>
                    </div>
                  }
                  @if (bloc.axis(); as a) {
                    <div class="axis faint">
                      <span>{{ a.from }}</span><span>{{ a.to }}</span>
                    </div>
                  }
                </div>
              }
              @case ('groups') {
                <div class="groups">
                  @for (g of bloc.groupRows(); track g.key) {
                    <button
                      type="button"
                      class="group"
                      (click)="bloc.add({ type: 'groupPicked', key: g.key })"
                    >
                      <span class="name" [title]="g.name">{{ g.name }}</span>
                      <span class="bar">
                        @for (p of g.parts; track p.key) {
                          <i
                            [style.width.%]="p.width"
                            [style.background]="'var(' + p.token + ')'"
                            [title]="p.label + ': ' + p.n"
                          ></i>
                        }
                      </span>
                      <span class="note data">{{ g.text }}</span>
                    </button>
                  }
                </div>
                <div class="legend">
                  @for (o of outcomes(); track o.key) {
                    <span class="item"
                      ><i class="dot" [style.background]="'var(' + o.token + ')'"></i
                      >{{ o.label }}</span
                    >
                  }
                </div>
              }
              @case ('trend') {
                @if (bloc.trend(); as chart) {
                  <app-time-chart
                    [data]="chart"
                    [height]="220"
                    [legend]="true"
                    (bucketClick)="
                      bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })
                    "
                    (rangeSelect)="
                      bloc.add({ type: 'rangePicked', from: $event.from, to: $event.to })
                    "
                  />
                }
              }
              @case ('change') {
                <table class="table">
                  <thead>
                    <tr>
                      <th>{{ splitLabel() }}</th>
                      <th class="r">{{ capital(rule().display.caseMany) }}</th>
                      <th class="r">Time between</th>
                      <th class="r">{{ rule().display.impact?.label }} change</th>
                      <th class="bar-col"></th>
                      <th class="r">Went down</th>
                    </tr>
                  </thead>
                  <tbody>
                    @for (c of bloc.changeRows(); track c.key) {
                      <tr>
                        <td>{{ c.name }}</td>
                        <td class="r data">{{ c.cases }}</td>
                        <td class="r data">{{ c.length }}</td>
                        <td class="r data">{{ c.changeText }}</td>
                        <td class="bar-col" aria-hidden="true">
                          <span class="diverge">
                            <i [class.down]="(c.change ?? 0) < 0" [style.width.%]="c.bar / 2"></i>
                          </span>
                        </td>
                        <td class="r data">{{ c.below }}</td>
                      </tr>
                    }
                  </tbody>
                </table>
                <p class="muted sub">
                  Time and change are the middle value of each group. Groups with few
                  {{ rule().display.caseMany }} move a lot.
                </p>
              }
            }
            @if (bloc.part(); as part) {
              <p class="muted sub part">{{ part }}</p>
            }
            @if (bloc.moreGroups(); as n) {
              <button
                type="button"
                class="text-btn"
                (click)="bloc.add({ type: 'allGroupsToggled' })"
              >
                {{ bloc.state().allGroups ? 'Show fewer' : 'Show all ' + n }}
              </button>
            }
          </div>
        } @else if (bloc.loading() && !bloc.result()) {
          <div class="skeleton" style="height: 120px"></div>
        }

        @if (bloc.casesOpen() && bloc.hasCases()) {
          <section class="panel fade-in">
            <div class="scroll">
              <table class="table">
                <thead>
                  <tr>
                    <th>Start (UTC)</th>
                    @if (rule().display.splitBy) {
                      <th>{{ splitLabel() }}</th>
                    }
                    <th>Length</th>
                    <th>Result</th>
                    @if (rule().display.impact; as i) {
                      <th class="r">{{ i.label }}</th>
                    }
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  @for (c of bloc.cases(); track $index) {
                    <tr
                      class="clickable"
                      tabindex="0"
                      (click)="bloc.add({ type: 'casePicked', item: c.item })"
                      (keydown.enter)="bloc.add({ type: 'casePicked', item: c.item })"
                    >
                      <td class="data">{{ c.start }}</td>
                      @if (rule().display.splitBy) {
                        <td>{{ c.group }}</td>
                      }
                      <td class="data">{{ c.length }}</td>
                      <td>{{ c.outcome }}</td>
                      @if (rule().display.impact) {
                        <td class="r data">{{ c.impact }}</td>
                      }
                      <td class="muted">
                        {{ c.values.join(' · ') }}
                        @if (c.missing) {
                          {{ c.missing }} without data
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
            <footer class="cases-foot muted">
              <span
                >{{ bloc.caseCount().shown }} of {{ bloc.caseCount().total }}, longest first</span
              >
              @if (bloc.caseCount().shown < bloc.caseCount().listed) {
                <button type="button" class="text-btn" (click)="bloc.add({ type: 'moreCases' })">
                  Show more
                </button>
              }
            </footer>
          </section>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    :host:empty {
      display: none;
    }
    .answer-line {
      margin: var(--sp-2) 0 0;
      font-size: var(--fs-md);
      color: var(--fg);
      max-width: 90ch;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
    }
    .dim {
      opacity: 0.6;
    }
    .lanes {
      display: grid;
      grid-template-columns: minmax(60px, max-content) 1fr max-content;
      align-items: center;
      gap: var(--sp-3) var(--sp-4);
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--fs-sm);
    }
    .note {
      font-size: var(--fs-sm);
      text-align: right;
      white-space: nowrap;
    }
    .track {
      position: relative;
      height: 22px;
      border-radius: var(--r-sm);
      background: color-mix(in srgb, var(--fg) 6%, transparent);
      overflow: hidden;
    }
    .mark {
      position: absolute;
      top: 0;
      bottom: 0;
      min-width: 3px;
      padding: 0;
      border: 0;
      cursor: pointer;
    }
    .mark:focus-visible {
      outline: 2px solid var(--fg);
      outline-offset: -2px;
    }
    .lane {
      display: contents;
    }
    .axis {
      grid-column: 2;
      display: flex;
      justify-content: space-between;
      font-size: var(--fs-xs);
    }
    .groups {
      display: flex;
      flex-direction: column;
      gap: var(--sp-1);
    }
    .group {
      display: grid;
      grid-template-columns: minmax(100px, 220px) 1fr 130px;
      align-items: center;
      gap: var(--sp-4);
      padding: var(--sp-2) 0;
      border: 0;
      background: none;
      color: inherit;
      text-align: left;
      cursor: pointer;
    }
    .bar {
      display: flex;
      height: 12px;
      border-radius: var(--r-pill);
      overflow: hidden;
    }
    .bar i {
      display: block;
    }
    .legend,
    .surface > .text-btn {
      margin-top: var(--sp-3);
    }
    .sub {
      margin: var(--sp-1) 0 0;
      font-size: var(--fs-sm);
    }
    .surface > .sub {
      margin-top: var(--sp-3);
    }
    .surface,
    .scroll {
      overflow-x: auto;
    }
    .r {
      text-align: right;
    }
    .bar-col {
      width: 26%;
      min-width: 90px;
    }
    .diverge {
      position: relative;
      display: block;
      height: 10px;
      background: linear-gradient(var(--line-strong), var(--line-strong)) center / 1px 100%
        no-repeat;
    }
    .diverge i {
      position: absolute;
      left: 50%;
      top: 0;
      bottom: 0;
      background: var(--s1);
    }
    .diverge i.down {
      left: auto;
      right: 50%;
      background: var(--danger);
    }
    .cases-foot {
      display: flex;
      justify-content: space-between;
      padding: var(--sp-3) var(--sp-4);
      font-size: var(--fs-sm);
    }
    @media (max-width: 640px) {
      .group {
        grid-template-columns: 1fr max-content;
      }
      .group .bar {
        grid-column: 1 / -1;
        grid-row: 2;
      }
    }
    /* A narrow screen gives the time line the whole width: squeezed beside the names it reads as all red. */
    @media (max-width: 640px) {
      .lanes {
        display: block;
      }
      .lane {
        display: grid;
        grid-template-columns: 1fr max-content;
        gap: var(--sp-2) var(--sp-4);
        margin-bottom: var(--sp-4);
      }
      .track {
        grid-column: 1 / -1;
        order: 1;
      }
      .mark {
        min-width: 1px;
      }
    }
  `,
})
export class RuleSection implements OnChanges {
  protected readonly bloc = inject(RuleSectionBloc);

  readonly rule = input.required<Rule>();
  readonly eyebrow = input('Rule');
  readonly defaultRange = input<DrillRange>('all');
  /** The field the dashboard's picked entity is a value of: `@source` for terminals. */
  readonly entityField = input<string | null>(null);
  /** What the split-by field is called. */
  readonly splitName = input<string | null>(null);

  ngOnChanges(): void {
    this.bloc.add({
      type: 'opened',
      rule: this.rule(),
      defaultRange: this.defaultRange(),
      entityField: this.entityField(),
    });
  }

  protected outcomes() {
    // Only what happened: a rule can name outcomes that this period does not have.
    const counts = this.bloc.result()?.total.outcomes ?? {};
    return visibleOutcomes(this.rule().display).filter((o) => Number(counts[o.key] ?? 0) > 0);
  }

  protected splitLabel(): string {
    return this.splitName() ?? this.capital((this.rule().display.splitBy ?? '').replace(/_/g, ' '));
  }

  protected capital(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}
