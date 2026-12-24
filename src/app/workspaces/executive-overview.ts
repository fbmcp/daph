// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { AssistInfo } from '../ai/assist';
import { followUps, withoutNotes } from '../ai/chat-memory';
import type { DashboardTile } from '../data/dashboard-types';
import { TileCard } from '../dashboards/tile';
import { Sparkline } from '../ui/sparkline';
import type { ExecutiveKpi, QuickAnswer } from './executive-model';

/** State of the compact inline AI answer card on Home (AI-assisted mode only). */
export interface InlineAnswer {
  question: string;
  steps: readonly string[];
  text: string;
  tiles: readonly DashboardTile[];
  busy: boolean;
  error: string | null;
}

interface TextPart {
  text: string;
  strong: boolean;
}

function splitBold(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: text.slice(last, at), strong: false });
    parts.push({ text: m[1]!, strong: true });
    last = at + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last), strong: false });
  return parts;
}

/**
 * Home's Executive Overview: always visible above Needs a look and Your data.
 *
 * Operates in two modes:
 * - Deterministic mode (`aiEnabled === false`): 4-cell KPI ribbon + instant Quick Answers grid.
 * - AI-assisted mode (`aiEnabled === true`): 4-cell KPI ribbon + compact takeaway pills + inline Quick-Ask bar
 *   with a compact streaming answer card directly on Home.
 */
@Component({
  selector: 'app-executive-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Sparkline, TileCard],
  template: `
    <section class="section" aria-labelledby="exec-title">
      <div class="section-head row">
        <div>
          <span class="eyebrow">01 · Executive overview</span>
          <h2 id="exec-title" class="section-title">At a glance</h2>
        </div>
        @if (aiEnabled() && latestBriefing(); as rep) {
          <a
            class="briefing-link muted"
            [routerLink]="rep.link!.path"
            [queryParams]="rep.link!.query ?? null"
            [title]="rep.detail"
          >
            Latest briefing: {{ rep.answer }} →
          </a>
        }
      </div>

      @if (loading()) {
        <div class="skeleton ribbon-skeleton"></div>
      } @else {
        @if (kpis().length) {
          <div class="ribbon" aria-label="Executive metrics">
            @for (kpi of kpis(); track kpi.id) {
              @if (kpi.link; as link) {
                <a
                  class="cell clickable"
                  [routerLink]="link.path"
                  [queryParams]="link.query ?? null"
                  [fragment]="link.fragment"
                  [attr.data-tone]="kpi.tone"
                >
                  <div class="cell-top">
                    <span class="cell-label">
                      @if (kpi.tone !== 'neutral') {
                        <span class="tone-dot" aria-hidden="true"></span>
                      }
                      {{ kpi.label }}
                    </span>
                    @if (kpi.delta) {
                      <span class="delta mono" [attr.data-tone]="kpi.tone">{{ kpi.delta }}</span>
                    }
                  </div>
                  <div class="cell-mid">
                    <span class="cell-value">{{ kpi.value }}</span>
                    @if (kpi.spark?.length) {
                      <app-sparkline class="cell-spark" [values]="kpi.spark!" />
                    }
                  </div>
                  <span class="cell-sub muted">{{ kpi.sub }}</span>
                </a>
              } @else {
                <div class="cell" [attr.data-tone]="kpi.tone">
                  <div class="cell-top">
                    <span class="cell-label">
                      @if (kpi.tone !== 'neutral') {
                        <span class="tone-dot" aria-hidden="true"></span>
                      }
                      {{ kpi.label }}
                    </span>
                    @if (kpi.delta) {
                      <span class="delta mono" [attr.data-tone]="kpi.tone">{{ kpi.delta }}</span>
                    }
                  </div>
                  <div class="cell-mid">
                    <span class="cell-value">{{ kpi.value }}</span>
                    @if (kpi.spark?.length) {
                      <app-sparkline class="cell-spark" [values]="kpi.spark!" />
                    }
                  </div>
                  <span class="cell-sub muted">{{ kpi.sub }}</span>
                </div>
              }
            }
          </div>
        }

        @if (!aiEnabled()) {
          <!-- Mode 1: Deterministic Quick Answers Grid (LLMs off) -->
          @if (answers().length) {
            <div class="qa-grid" aria-label="Quick answers">
              @for (a of answers(); track a.id) {
                @if (a.link; as link) {
                  <a
                    class="qa-card clickable"
                    [routerLink]="link.path"
                    [queryParams]="link.query ?? null"
                    [fragment]="link.fragment"
                    [attr.data-tone]="a.tone"
                  >
                    <div class="qa-head">
                      <span class="eyebrow qa-q">
                        @if (a.tone !== 'neutral') {
                          <span class="tone-dot" aria-hidden="true"></span>
                        }
                        {{ a.question }}
                      </span>
                      <span class="arrow" aria-hidden="true">→</span>
                    </div>
                    <strong class="qa-answer">{{ a.answer }}</strong>
                    <span class="qa-detail muted">{{ a.detail }}</span>
                  </a>
                } @else {
                  <div class="qa-card" [attr.data-tone]="a.tone">
                    <div class="qa-head">
                      <span class="eyebrow qa-q">
                        @if (a.tone !== 'neutral') {
                          <span class="tone-dot" aria-hidden="true"></span>
                        }
                        {{ a.question }}
                      </span>
                    </div>
                    <strong class="qa-answer">{{ a.answer }}</strong>
                    <span class="qa-detail muted">{{ a.detail }}</span>
                  </div>
                }
              }
            </div>
          }
        } @else {
          <!-- Mode 2: AI-Assisted Mode (KPI Ribbon + Inline Quick-Ask Card) -->
          <div class="ask-box">
            <div class="ask-head">
              <span class="eyebrow ask-title">✦ Quick answer</span>
              @if (aiInfo(); as info) {
                <span class="where faint" [title]="(info.host ?? info.provider) + ' · ' + info.model">
                  {{ info.cloud ? 'Cloud model' : 'Local model' }} ·
                  <span class="mono">{{ info.model }}</span>
                </span>
              }
            </div>

            <form class="ask-form" (submit)="submit($event)">
              <input
                type="text"
                class="ask-input"
                placeholder="Ask an executive question across your data…"
                aria-label="Ask an executive question across your data"
                [value]="draft()"
                [disabled]="!!inlineAnswer()?.busy"
                (input)="draft.set($any($event.target).value)"
              />
              @if (inlineAnswer()?.busy) {
                <button type="button" class="btn small" (click)="stopped.emit()">Stop</button>
              } @else {
                <button
                  type="submit"
                  class="btn primary small"
                  [disabled]="!draft().trim()"
                >
                  Ask
                </button>
              }
            </form>

            @if (aiInfo()?.cloud) {
              <p class="cloud-note faint">
                Questions and the numbers read to answer them are sent to
                {{ aiInfo()!.host ?? aiInfo()!.provider }}.
              </p>
            }

            @if (prompts().length && !inlineAnswer()) {
              <div class="chips" role="list" aria-label="Suggested executive questions">
                @for (p of prompts(); track p) {
                  <button type="button" class="chip" role="listitem" (click)="pickPrompt(p)">
                    {{ p }}
                  </button>
                }
              </div>
            }

            @if (inlineAnswer(); as ans) {
              <div class="inline-answer" aria-live="polite">
                <div class="answer-bar">
                  <span class="answer-q">{{ ans.question }}</span>
                  <div class="answer-controls">
                    @if (!ans.busy && (cleanText() || ans.tiles.length)) {
                      <button
                        type="button"
                        class="btn ghost small"
                        (click)="openedInChat.emit(ans.question)"
                      >
                        Open in full chat →
                      </button>
                    }
                    <button
                      type="button"
                      class="btn ghost small"
                      aria-label="Clear answer"
                      title="Clear answer"
                      (click)="cleared.emit()"
                    >
                      ×
                    </button>
                  </div>
                </div>

                @if (ans.busy) {
                  <p class="step-line muted">
                    <span class="spinner" aria-hidden="true"></span>
                    {{ latestStep() || 'Reading your data…' }}
                  </p>
                }

                @if (ans.error) {
                  <div class="answer-error">
                    <span>{{ ans.error }}</span>
                    <button
                      type="button"
                      class="btn small"
                      (click)="asked.emit(ans.question)"
                    >
                      Try again
                    </button>
                  </div>
                }

                @if (cleanText(); as body) {
                  <p class="answer-body">
                    @for (part of boldParts(body); track $index) {
                      @if (part.strong) {
                        <strong>{{ part.text }}</strong>
                      } @else {
                        <span>{{ part.text }}</span>
                      }
                    }
                  </p>
                }

                @if (visibleTiles().length) {
                  <div class="answer-tiles">
                    @for (tile of visibleTiles(); track tile.id) {
                      @defer {
                        <app-tile [tile]="tile" [height]="145" />
                      } @placeholder {
                        <div class="skeleton tile-skeleton"></div>
                      }
                    }
                  </div>
                }

                @if (!ans.busy && nextQuestions().length) {
                  <div class="chips followups" aria-label="Follow-up questions">
                    @for (f of nextQuestions(); track f) {
                      <button type="button" class="chip" (click)="pickPrompt(f)">
                        {{ f }}
                      </button>
                    }
                  </div>
                }
              </div>
            }
          </div>
        }
      }
    </section>
  `,
  styles: `
    .section {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .section-head.row {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: var(--sp-4);
      flex-wrap: wrap;
    }
    .section-head .eyebrow {
      display: block;
      margin-bottom: var(--sp-1);
    }
    .briefing-link {
      text-decoration: none;
      font-size: var(--fs-sm);
    }
    .briefing-link:hover {
      color: var(--fg);
    }
    .section-title {
      font-size: var(--fs-xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
    }
    .ribbon-skeleton {
      height: 112px;
      border-radius: var(--r-lg);
    }
    .ribbon {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      overflow: hidden;
    }
    .cell {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      padding: var(--sp-4) var(--sp-5);
      border-left: 1px solid var(--line);
      margin-left: -1px;
      text-decoration: none;
      color: inherit;
      min-width: 0;
      transition: background var(--t-fast) var(--ease);
    }
    .cell.clickable:hover {
      background: var(--hover);
    }
    .cell-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .cell-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-xs);
      color: var(--fg-2);
      font-weight: var(--fw-medium);
    }
    .cell-mid {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: var(--sp-3);
    }
    .cell-value {
      font-size: var(--fs-2xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      line-height: 1.1;
    }
    .cell-spark {
      width: 72px;
      height: 24px;
      flex: none;
      color: var(--fg-2);
    }
    .cell-sub {
      font-size: var(--fs-xs);
      line-height: 1.35;
    }
    .delta {
      font-size: var(--fs-xs);
      padding: 1px 7px;
      border-radius: var(--r-pill);
      background: color-mix(in srgb, var(--fg-3) 12%, transparent);
      color: var(--fg-2);
    }
    .delta[data-tone='ok'] {
      color: var(--ok);
      background: color-mix(in srgb, var(--ok) 12%, transparent);
    }
    .delta[data-tone='warn'] {
      color: var(--warn);
      background: color-mix(in srgb, var(--warn) 14%, transparent);
    }
    .delta[data-tone='danger'] {
      color: var(--danger);
      background: color-mix(in srgb, var(--danger) 12%, transparent);
    }
    .tone-dot {
      flex: none;
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    [data-tone='ok'] .tone-dot {
      background: var(--ok);
    }
    [data-tone='warn'] .tone-dot {
      background: var(--warn);
    }
    [data-tone='danger'] .tone-dot {
      background: var(--danger);
    }

    /* Mode 1: Deterministic Quick Answers Grid */
    .qa-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: var(--sp-3);
    }
    .qa-card {
      display: flex;
      flex-direction: column;
      gap: var(--sp-1);
      padding: var(--sp-4) var(--sp-5);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      text-decoration: none;
      color: inherit;
      transition:
        border-color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    .qa-card.clickable:hover {
      border-color: var(--line-strong);
      background: var(--hover);
    }
    .qa-card.clickable:hover .arrow {
      transform: translateX(3px);
      color: var(--fg);
    }
    .qa-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .qa-q {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .qa-answer {
      font-size: var(--fs-md);
      font-weight: var(--fw-strong);
      margin-top: 2px;
    }
    .qa-detail {
      font-size: var(--fs-sm);
      line-height: 1.4;
    }
    .arrow {
      flex: none;
      color: var(--fg-3);
      transition:
        transform var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }

    /* Mode 2: AI-Assisted Mode */
    .ask-box {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      padding: var(--sp-4) var(--sp-5);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
    }
    .ask-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .ask-title {
      color: var(--fg-2);
    }
    .where {
      font-size: var(--fs-xs);
    }
    .ask-form {
      display: flex;
      gap: var(--sp-2);
      align-items: center;
    }
    .ask-input {
      flex: 1;
      min-width: 0;
      padding: 8px 12px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--bg);
      color: var(--fg);
      font-size: var(--fs-sm);
      font-family: inherit;
    }
    .ask-input:focus {
      outline: none;
      border-color: var(--accent);
    }
    .cloud-note {
      margin: -4px 0 0;
      font-size: var(--fs-2xs);
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
    }
    .chip {
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--bg);
      color: var(--fg-2);
      padding: 5px 12px;
      font-size: var(--fs-xs);
      font-family: inherit;
      cursor: pointer;
      text-align: left;
      transition:
        border-color var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    .chip:hover {
      border-color: var(--line-strong);
      color: var(--fg);
      background: var(--hover);
    }
    .inline-answer {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      padding-top: var(--sp-3);
      border-top: 1px solid var(--line);
    }
    .answer-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .answer-q {
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
    }
    .answer-controls {
      display: flex;
      align-items: center;
      gap: var(--sp-1);
    }
    .step-line {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-2);
      margin: 0;
      font-size: var(--fs-xs);
    }
    .spinner {
      width: 12px;
      height: 12px;
      border-radius: 50%;
      border: 2px solid var(--line-strong);
      border-top-color: var(--fg);
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin {
      to {
        transform: rotate(360deg);
      }
    }
    .answer-body {
      margin: 0;
      font-size: var(--fs-sm);
      line-height: 1.55;
      white-space: pre-line;
    }
    .answer-error {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
      padding: var(--sp-3);
      border: 1px solid color-mix(in srgb, var(--danger) 35%, transparent);
      border-radius: var(--r-md);
      color: var(--danger);
      font-size: var(--fs-sm);
    }
    .answer-tiles {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      gap: var(--sp-3);
    }
    .tile-skeleton {
      height: 168px;
      border-radius: var(--r-md);
    }
    .followups {
      padding-top: var(--sp-1);
    }
    @media (max-width: 640px) {
      .cell {
        border-left: 0;
        border-top: 1px solid var(--line);
        margin-left: 0;
        margin-top: -1px;
      }
    }
  `,
})
export class ExecutiveOverview {
  readonly kpis = input<readonly ExecutiveKpi[]>([]);
  readonly answers = input<readonly QuickAnswer[]>([]);
  readonly prompts = input<readonly string[]>([]);
  readonly aiEnabled = input(false);
  readonly aiInfo = input<AssistInfo | null>(null);
  readonly inlineAnswer = input<InlineAnswer | null>(null);
  readonly loading = input(false);

  readonly asked = output<string>();
  readonly stopped = output<void>();
  readonly cleared = output<void>();
  readonly openedInChat = output<string>();

  protected readonly draft = signal('');

  protected readonly latestBriefing = computed(() => {
    const b = this.answers().find((a) => a.id === 'briefing');
    return b?.link ? b : null;
  });

  protected readonly cleanText = computed(() => {
    const t = this.inlineAnswer()?.text ?? '';
    return withoutNotes(t);
  });

  protected readonly nextQuestions = computed(() => {
    const t = this.inlineAnswer()?.text ?? '';
    return followUps(t);
  });

  protected readonly latestStep = computed(() => {
    const steps = this.inlineAnswer()?.steps ?? [];
    return steps.length ? steps[steps.length - 1]! : '';
  });

  /** Show at most 2 compact tiles inline so Home stays scannable. */
  protected readonly visibleTiles = computed(() => (this.inlineAnswer()?.tiles ?? []).slice(0, 2));

  protected boldParts(text: string): TextPart[] {
    return splitBold(text);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const q = this.draft().trim();
    if (!q || this.inlineAnswer()?.busy) return;
    this.draft.set('');
    this.asked.emit(q);
  }

  protected pickPrompt(question: string): void {
    if (this.inlineAnswer()?.busy) return;
    this.draft.set('');
    this.asked.emit(question);
  }
}
