// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { AssistService } from '../ai/assist';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { compact } from '../charts/format';
import { Me } from '../core/me';
import { AttentionItem } from '../overview/attention';
import { Sparkline } from '../ui/sparkline';
import { PRESET_META, WorkspaceDef } from './shared/workspace-resolver';
import { WorkspaceHubBloc } from './workspace-hub.bloc';
import { HomeHouses } from '../houses/home-houses';
import { UpcomingList } from '../houses/upcoming-list';
import { ExecutiveOverview } from './executive-overview';

/**
 * Home: what needs a look today, the user's own houses this week (when there are any), then one card per workspace
 * with its headline figure.
 */
@Component({
  selector: 'app-workspace-hub',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkspaceHubBloc],
  imports: [RouterLink, Sparkline, HomeHouses, UpcomingList, ExecutiveOverview],
  template: `
    <header class="head">
      <div>
        <span class="eyebrow">{{ bloc.today }}</span>
        <h1>{{ bloc.greeting() }}</h1>
        @if (bloc.headline(); as line) {
          <p class="page-lead">{{ line }}</p>
        } @else {
          <div class="skeleton lead-skeleton"></div>
        }
      </div>
      @if (me.canChangeWorkflows()) {
        <a class="btn" routerLink="/settings/workflows/new">+ Set up data ingestion</a>
      }
    </header>

    @if (workflows.error()) {
      <div class="error-box">Could not load workflows from fbmcp-c.</div>
    } @else if (!workflows.hasValue()) {
      <div class="grid">
        @for (n of [1, 2, 3]; track n) {
          <div class="skeleton card-skeleton"></div>
        }
      </div>
    } @else if (workspaces().length === 0) {
      <section class="section">
        <span class="eyebrow">Get started</span>
        <h2 class="section-title">Pick what your data looks like</h2>
        <p class="muted">
          The preset decides the dashboard you get. You can change it later in the workflow.
        </p>
        <div class="preset-row">
          @for (p of presetList; track p.preset) {
            <a
              class="preset-card"
              routerLink="/settings/workflows/new"
              [queryParams]="{ preset: p.preset }"
            >
              <span class="dot" [style.background]="'var(' + p.badgeToken + ')'"></span>
              <strong>{{ p.label }}</strong>
              <span class="muted desc">{{ p.tagline }}</span>
            </a>
          }
        </div>
      </section>
    } @else {
      <app-executive-overview
        [kpis]="bloc.executiveKpis()"
        [answers]="bloc.quickAnswers()"
        [prompts]="bloc.executivePrompts()"
        [aiEnabled]="ai()"
        [aiInfo]="bloc.aiInfo()"
        [inlineAnswer]="bloc.inlineAnswer()"
        [loading]="bloc.loading()"
        (asked)="bloc.add({ type: 'asked', question: $event })"
        (stopped)="bloc.add({ type: 'askStopped' })"
        (cleared)="bloc.add({ type: 'askCleared' })"
        (openedInChat)="bloc.add({ type: 'askOpenedInChat', question: $event })"
      />

      @if (bloc.showToday()) {
        <section class="section" aria-labelledby="look-title">
          <div class="section-head">
            <span class="eyebrow">02 · Needs a look</span>
            <h2 id="look-title" class="section-title">{{ bloc.lookTitle() }}</h2>
          </div>
          @if (bloc.failed()) {
            <div class="error-box">Could not load today's numbers from fbmcp-c.</div>
          } @else if (bloc.loading()) {
            <div class="skeleton list-skeleton"></div>
          } @else if (
            bloc.items().length === 0 &&
            !bloc.ownHouses()?.today?.length &&
            bloc.urgentIncidents().length === 0
          ) {
            <div class="quiet">
              <span class="ok-dot" aria-hidden="true"></span>
              <div>
                @if (bloc.ownHouses()) {
                  <strong>Nothing needs you today.</strong>
                  <p class="muted">
                    No overdue maintenance, and no arrivals, departures or tasks today.
                  </p>
                } @else {
                  <strong>No spikes.</strong>
                  <p class="muted">
                    No workflow, rule, run or agent is far above its usual day in
                    {{ bloc.dataIsLagging() ? 'the latest data window' : 'the last 24 hours' }}.
                    Open a workspace to see which sources went quiet.
                  </p>
                }
              </div>
            </div>
          } @else {
            @if (bloc.ownHouses(); as own) {
              @if (own.today.length) {
                <div class="houses-today">
                  <app-upcoming-list
                    [items]="own.today"
                    [today]="own.asOf"
                    [slug]="bloc.realEstate()!.slug"
                    [limit]="8"
                    more="more on your houses"
                  />
                </div>
              }
            }
            @if (bloc.urgentIncidents().length) {
              <ul class="look">
                @for (inc of bloc.urgentIncidents(); track inc.id) {
                  <li>
                    <a
                      class="look-row"
                      [routerLink]="['/w', inc.workspaceSlug, 'incidents', inc.id]"
                    >
                      <span
                        class="tone"
                        [class.warn]="inc.severity === 'high'"
                        aria-hidden="true"
                      ></span>
                      <span class="look-text">
                        <span class="look-main">{{ inc.key }} · {{ inc.title }}</span>
                        <span class="look-why">
                          {{ inc.severity }} · {{ inc.status }}
                          @if (inc.external; as ext) {
                            · {{ ext.externalKey }}
                          }
                        </span>
                      </span>
                    </a>
                  </li>
                }
              </ul>
            }
            @if (bloc.items().length) {
              <ul class="look">
                @for (item of bloc.items(); track item.text) {
                  <li>
                    <a
                      class="look-row"
                      [routerLink]="item.link?.path ?? null"
                      [queryParams]="item.link?.query ?? null"
                      [class.static]="!item.link"
                    >
                      <span
                        class="tone"
                        [class.warn]="item.kind === 'slow'"
                        aria-hidden="true"
                      ></span>
                      <span class="look-text">
                        <span class="look-main">{{ item.text }}</span>
                        <span class="look-why">{{ item.why }}</span>
                      </span>
                      @if (item.spark?.length) {
                        <app-sparkline class="look-spark" [values]="item.spark!" />
                      }
                      @if (item.link) {
                        <span class="arrow" aria-hidden="true">→</span>
                      }
                    </a>
                    @if (ai()) {
                      <button
                        type="button"
                        class="btn ghost small explain"
                        title="Ask the assistant what is behind this"
                        (click)="bloc.add({ type: 'explained', item })"
                      >
                        ✦ Explain
                      </button>
                    }
                  </li>
                }
              </ul>
            }
          }
        </section>
      }

      @if (bloc.realEstate(); as re) {
        <app-home-houses [slug]="re.slug" [currency]="re.currency ?? 'GBP'" eyebrow="This week" />
      }

      <section class="section" aria-labelledby="ws-title">
        <div class="section-head">
          <span class="eyebrow">{{ bloc.showToday() ? '03' : '02' }} · Workspaces</span>
          <h2 id="ws-title" class="section-title">Your data</h2>
        </div>
        <div class="grid">
          @for (ws of workspaces(); track ws.slug) {
            @let sum = bloc.summaries().get(ws.slug);
            <a class="card" [routerLink]="['/w', ws.slug]">
              <div class="card-top">
                <span class="eyebrow preset">
                  <span class="dot" [style.background]="'var(' + meta(ws).badgeToken + ')'"></span>
                  {{ meta(ws).label }}
                </span>
                @if (sum) {
                  @if (sum.issues.length) {
                    <span class="status bad">{{ issueLabel(sum.issues) }}</span>
                  } @else {
                    <span
                      class="status"
                      [class.ok]="!sum.empty"
                      [class.muted-pill]="sum.empty"
                      [title]="sum.okTitle"
                      >{{ sum.okLabel }}</span
                    >
                  }
                }
              </div>
              <h3>{{ ws.title }}</h3>

              @if (!sum) {
                <div class="skeleton figure-skeleton"></div>
              } @else if (sum.figure !== null) {
                <div class="figure-row">
                  <span class="figure">{{ compact(sum.figure) }}</span>
                  @if (sum.change; as c) {
                    <span
                      class="change"
                      [class.up]="c.tone === 'up'"
                      [class.down]="c.tone === 'down'"
                      [title]="c.title"
                    >
                      {{ c.label }}
                    </span>
                  }
                </div>
                <span class="muted figure-label">{{ sum.figureLabel }}</span>
                @if (sum.spark.length) {
                  <app-sparkline class="card-spark" [values]="sum.spark" />
                }
              } @else {
                <p class="muted tagline">{{ meta(ws).tagline }}</p>
              }

              <div class="card-foot">
                <span class="faint">
                  {{ ws.workflows.length }}
                  {{ ws.workflows.length === 1 ? 'workflow' : 'workflows' }}
                  @if (ws.inferred) {
                    · inferred preset
                  }
                </span>
                <span class="open-link">Open →</span>
              </div>
            </a>
          }
        </div>
      </section>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--sp-7);
    }
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--sp-4);
      flex-wrap: wrap;
      padding-top: var(--sp-4);
    }
    .head h1 {
      margin-top: var(--sp-2);
      font-size: var(--fs-3xl);
    }
    .lead-skeleton {
      width: 360px;
      height: 22px;
      margin-top: var(--sp-3);
    }
    .section {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .section-head {
      display: flex;
      flex-direction: column;
      gap: var(--sp-1);
    }
    .section-title {
      font-size: var(--fs-xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
    }
    .list-skeleton {
      height: 168px;
      border-radius: var(--r-lg);
    }
    .card-skeleton {
      height: 260px;
      border-radius: var(--r-lg);
    }
    .quiet {
      display: flex;
      gap: var(--sp-4);
      align-items: flex-start;
      padding: var(--sp-5);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
    }
    .quiet p {
      margin: var(--sp-1) 0 0;
    }
    .ok-dot {
      flex: none;
      width: 10px;
      height: 10px;
      margin-top: 6px;
      border-radius: 50%;
      background: var(--ok);
      box-shadow: 0 0 0 4px color-mix(in srgb, var(--ok) 18%, transparent);
    }
    .look {
      list-style: none;
      margin: 0;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      overflow: hidden;
    }
    .look li + li {
      border-top: 1px solid var(--line);
    }
    .look li {
      display: flex;
      align-items: center;
    }
    .look li .look-row {
      flex: 1;
      min-width: 0;
    }
    .explain {
      flex: none;
      margin-right: 10px;
    }
    .look-row {
      display: flex;
      align-items: center;
      gap: var(--sp-4);
      padding: var(--sp-4) var(--sp-5);
      text-decoration: none;
      transition: background var(--t-fast) var(--ease);
    }
    .look-row:not(.static):hover {
      background: var(--hover);
    }
    .look-row:not(.static):hover .arrow {
      transform: translateX(3px);
      color: var(--fg);
    }
    .tone {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--danger);
    }
    .tone.warn {
      background: var(--warn);
    }
    .look-text {
      flex: 1;
      min-width: 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .look-main {
      font-weight: var(--fw-medium);
    }
    .look-why {
      font-size: var(--fs-sm);
      color: var(--fg-3);
    }
    .look-spark {
      flex: none;
      width: 120px;
      height: 28px;
      color: var(--fg-2);
    }
    .arrow {
      flex: none;
      color: var(--fg-3);
      transition:
        transform var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
      gap: var(--sp-4);
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      min-height: 260px;
      padding: var(--sp-5);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      text-decoration: none;
      transition:
        border-color var(--t-fast) var(--ease),
        transform var(--t-med) var(--ease),
        box-shadow var(--t-med) var(--ease);
    }
    .card:hover {
      border-color: var(--line-strong);
      transform: translateY(-2px);
      box-shadow: var(--shadow-pop);
    }
    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-2);
    }
    .preset {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .status {
      padding: 2px 10px;
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
    }
    .status.ok {
      color: var(--ok);
      background: color-mix(in srgb, var(--ok) 12%, transparent);
    }
    .status.muted-pill {
      color: var(--fg-3);
      background: color-mix(in srgb, var(--fg-3) 12%, transparent);
    }
    .status.bad {
      color: var(--danger);
      background: color-mix(in srgb, var(--danger) 12%, transparent);
    }
    .card h3 {
      font-size: var(--fs-xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
    }
    .figure-row {
      display: flex;
      align-items: baseline;
      gap: var(--sp-3);
      margin-top: var(--sp-3);
    }
    .figure-label {
      font-size: var(--fs-sm);
    }
    .figure-skeleton {
      height: 96px;
      margin-top: var(--sp-3);
    }
    .card-spark {
      margin-top: var(--sp-2);
      height: 40px;
      color: var(--fg);
    }
    .tagline {
      margin: var(--sp-2) 0 0;
    }
    .card-foot {
      margin-top: auto;
      padding-top: var(--sp-3);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: var(--fs-sm);
    }
    .open-link {
      font-weight: var(--fw-medium);
    }
    .houses-today {
      padding: var(--sp-2) var(--sp-5);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
    }
    .preset-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: var(--sp-3);
      margin-top: var(--sp-2);
    }
    .preset-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--sp-2);
      padding: var(--sp-5);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      text-decoration: none;
      transition: border-color var(--t-fast) var(--ease);
    }
    .preset-card:hover {
      border-color: var(--accent);
    }
    .desc {
      font-size: var(--fs-sm);
      line-height: 1.45;
    }
    @media (max-width: 640px) {
      .head h1 {
        font-size: var(--fs-2xl);
      }
      .look-spark {
        display: none;
      }
    }
  `,
})
export class WorkspaceHub {
  protected readonly bloc = inject(WorkspaceHubBloc);
  protected readonly me = inject(Me);

  protected readonly presetList = Object.values(PRESET_META);
  protected readonly workflows = this.bloc.workflows;
  protected readonly workspaces = this.bloc.workspaces;
  protected readonly compact = compact;
  /** Whether the assistant can be asked: then each finding has "Explain". */
  protected readonly ai = inject(AssistService).available;

  protected meta(ws: WorkspaceDef) {
    return PRESET_META[ws.preset];
  }

  protected issueLabel(issues: readonly AttentionItem[]): string {
    return issues.length === 1 ? '1 needs a look' : `${issues.length} need a look`;
  }
}
