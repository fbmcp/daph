// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Pin } from '../dashboards/pin';
import { pinOptions } from '../dashboards/spec';
import { Comparison, compareToUsual } from '../overview/attention';
import { heatRows } from './heatmap';
import { usualBand } from '../charts/usual';
import { CdkMenu, CdkMenuItem, CdkMenuItemRadio, CdkMenuTrigger } from '@angular/cdk/menu';
import { WorkflowHeatmap } from './workflow-heatmap';
import { formatRange } from '../charts/format';
import { ChartData, TimeChart, TimeRange } from '../charts/time-chart';
import { seriesToken, seriesVar } from '../charts/palette';
import { DataService } from '../core/data';
import { LiveService } from '../core/live';
import { LiveScope } from '../ui/live-scope';
import { SegPill } from '../ui/seg-pill';
import { CategoryPanel } from './category-panel';
import { RowDrawer } from './row-drawer';
import { RowsTable } from './rows-table';
import { isOutcome, parseRule, RulePick, ruleParam } from './rules';
import { RuleFilter, RulesPanel } from './rules-panel';
import {
  activeTab,
  categoryParam,
  collectWorkflowIds,
  Crumb,
  crumbs,
  DAILY_FROM,
  DAY,
  dailyChart,
  dateParam,
  exploreView,
  histogramChart,
  isoParam,
  latestWindow,
  listTerminals,
  mergeHistograms,
  parseCategory,
  parseWorkflows,
  PRESETS,
  resolveRange,
  toggleWorkflow,
  widthLabel,
  splitChart,
} from './view';

interface Ranked {
  label: string;
  total: number;
  share: number;
  color: string;
  /** Against the period before; null for "Other", or while it loads. */
  cmp: Comparison | null;
}

const numberFormat = new Intl.NumberFormat();

/**
 * Explore: the drill-down. Two views share the filters: Events (how often the workflows matched) and
 * Flows (how the rules' flows ended, and how long they took). Everything on screen follows the URL (workflow, terminal, time range, open row),
 * so the browser's back button steps back up a level and every view can be shared as a link.
 *
 * Long ranges come from the summaries (one number per terminal and day); shorter ones from the row
 * histogram (a few hundred buckets). Neither ever sends the rows themselves to the chart.
 */
@Component({
  selector: 'app-graphs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RulesPanel,
    TimeChart,
    RowsTable,
    RowDrawer,
    SegPill,
    LiveScope,
    CategoryPanel,
    RouterLink,
    Pin,
    WorkflowHeatmap,
    CdkMenu,
    CdkMenuItem,
    CdkMenuItemRadio,
    CdkMenuTrigger,
  ],
  template: `
    <div class="head">
      <h1>Explore</h1>
      <p class="muted sub">
        {{ rangeText() }}
        @if (followsNow()) {
          <button
            class="live"
            [class.on]="isLive()"
            [attr.data-state]="live.state()"
            (click)="toggleLive()"
            [title]="
              isLive()
                ? 'Live: refreshes when runs finish and every 30 s. Click to pause.'
                : 'Paused. Click to follow new data.'
            "
          >
            <app-live-scope [active]="isLive()" [colorToken]="liveScopeToken()" />{{
              isLive() ? 'Live' : 'Paused'
            }}
            @if (isLive() && updatedAt(); as u) {
              <span class="faint data">· {{ u }}</span>
            }
          </button>
        }
      </p>
    </div>

    <div class="filter-bar" role="search" aria-label="Filters">
      <div class="controls">
        <select
          class="input"
          [class.data]="selectedWorkflows().length === 1"
          aria-label="Workflow"
          (change)="setWorkflow($any($event.target).value)"
        >
          <option value="" [selected]="selectedWorkflows().length === 0">All workflows</option>
          @if (selectedWorkflows().length > 1) {
            <option [value]="wf()" selected>{{ selectedWorkflows().length }} workflows</option>
          }
          @for (w of allWorkflowIds(); track w) {
            <option [value]="w" [selected]="singleWorkflow() === w">{{ w }}</option>
          }
        </select>
        <input
          class="input mono terminal"
          list="terminal-list"
          placeholder="All sources"
          aria-label="Source"
          [value]="t() ?? ''"
          (change)="setTerminal($any($event.target).value.trim() || undefined)"
        />
        <datalist id="terminal-list">
          @for (term of knownTerminals(); track term) {
            <option [value]="term"></option>
          }
        </datalist>
        <div class="seg" appSegPill role="group" aria-label="Time range">
          @for (p of presets; track p.id) {
            <button [class.on]="!zoomed() && preset() === p.id" (click)="setPreset(p.id)">
              {{ p.id }}
            </button>
          }
          <button
            [class.on]="zoomed()"
            [attr.aria-expanded]="datesOpen()"
            title="Pick two UTC days"
            (click)="datesOpen.set(!datesOpen())"
          >
            Custom
          </button>
        </div>
        @if (zoomed() && !wholeDays() && !datesOpen()) {
          <button
            class="custom-range"
            title="The custom range (UTC). Click to pick days instead."
            (click)="datesOpen.set(true)"
          >
            {{ rangeText() }}
          </button>
        } @else if (datesOpen() || zoomed()) {
          <div class="dates fade-in" role="group" aria-label="Custom UTC date range">
            <input
              type="date"
              class="input date mono"
              aria-label="From date (UTC)"
              [value]="fromDate()"
              (change)="setDateRange($any($event.target).value, toDate())"
            />
            <span class="faint">–</span>
            <input
              type="date"
              class="input date mono"
              aria-label="To date (UTC)"
              [value]="toDate()"
              (change)="setDateRange(fromDate(), $any($event.target).value)"
            />
          </div>
        }
        <button class="btn reset" [disabled]="!filtered()" (click)="reset()">Reset</button>
      </div>

      <nav class="trail" aria-label="Where you are">
        @for (c of trail(); track $index; let last = $last) {
          @if (c.params === null) {
            <span class="here" aria-current="location" [class.mono]="c.kind === 'source'"
              >{{ c.label }}</span
            >
          } @else if (c.path) {
            <a [routerLink]="c.path">{{ c.label }}</a>
          } @else {
            <button [class.mono]="c.kind === 'source'" (click)="goCrumb(c)">{{ c.label }}</button>
          }
          @if (!last) {
            <span class="sep" aria-hidden="true">›</span>
          }
        }
      </nav>
    </div>

    <div class="views" role="tablist" aria-label="What to explore">
      <button
        role="tab"
        [class.on]="events()"
        [attr.aria-selected]="events()"
        (click)="setView('events')"
      >
        <span class="view-name">Events</span>
        <span class="view-sub">How often it happened</span>
      </button>
      <button
        role="tab"
        [class.on]="!events()"
        [class.dim]="hasRules() === false"
        [attr.aria-selected]="!events()"
        [title]="hasRules() === false ? noRulesText() : ''"
        (click)="setView('flows')"
      >
        <span class="view-name">Flows</span>
        <span class="view-sub">Did it work, and how fast</span>
      </button>
    </div>

    @if (older(); as o) {
      <div class="older fade-in" role="status">
        <span>
          No events in {{ o.where }}. The newest data is from <b>{{ o.newest }}</b>.
        </span>
        <button class="btn small" (click)="goTo(o.from, o.to)">Show {{ o.span }}</button>
      </div>
    }

    @if (events()) {
      <div class="explain-row">
        <p class="lead">
          @if (total() === 0) {
            No events in this range.
          } @else if (heatMode()) {
            @if (!heat().length) {
              <span class="faint">Reading the workflows…</span>
            } @else if (unusualCount() === 1) {
              <b class="data">{{ heat()[0].label }}</b> had times far above its usual; the rest look as
              usual.
            } @else if (unusualCount()) {
              <b>{{ unusualCount() }}</b> of {{ heat().length }} workflows had times far above
              their usual.
            } @else {
              All {{ heat().length }} workflows look as usual.
            }
          } @else if (total() === null) {
            <span class="faint">Reading the events…</span>
          } @else {
            <b class="data">{{ fmt(total()) }}</b> events{{ sourceText() }}@if (change(); as c) {,
              <span
                class="change"
                [class.up]="c.tone === 'up'"
                [class.down]="c.tone === 'down'"
                [title]="c.title.replace('usually', previousText() + ':')"
                >{{ c.label }}</span
              >&nbsp;{{ previousText() }}}.
          }
        </p>
        <app-pin [options]="pins()" />
      </div>

      <section class="panel chart-panel">
        <div class="panel-head">
          <h2>{{ heatMode() ? 'Events by workflow' : 'Events over time' }}</h2>
          <div class="controls">
            <span class="faint hint drill-hint">{{
              heatMode()
                ? 'Click a name or a cell to drill in'
                : 'Click a bar to drill in · drag to zoom'
            }}</span>
            <button
              class="icon-btn"
              title="Chart options"
              aria-label="Chart options"
              [cdkMenuTriggerFor]="chartMenu"
            >
              <svg viewBox="0 0 16 16" aria-hidden="true">
                <circle cx="3.5" cy="8" r="1.2" />
                <circle cx="8" cy="8" r="1.2" />
                <circle cx="12.5" cy="8" r="1.2" />
              </svg>
            </button>
            <ng-template #chartMenu>
              <div class="pop-menu" cdkMenu>
                <div class="menu-label">Time</div>
                <button
                  class="menu-item"
                  cdkMenuItem
                  [cdkMenuItemDisabled]="!canZoomIn()"
                  (cdkMenuItemTriggered)="zoomIn()"
                >
                  Zoom in <span class="faint key">a third as wide</span>
                </button>
                <button
                  class="menu-item"
                  cdkMenuItem
                  [cdkMenuItemDisabled]="!canZoomOut()"
                  (cdkMenuItemTriggered)="zoomOut()"
                >
                  Zoom out <span class="faint key">three times as wide</span>
                </button>
                <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="pan(-1)">
                  Move earlier
                </button>
                <button
                  class="menu-item"
                  cdkMenuItem
                  [cdkMenuItemDisabled]="followsNow()"
                  (cdkMenuItemTriggered)="pan(1)"
                >
                  Move later
                </button>
                @if (!heatMode()) {
                  <div class="menu-sep"></div>
                  <div class="menu-label">Scale</div>
                  <button
                    class="menu-item"
                    cdkMenuItemRadio
                    [cdkMenuItemChecked]="!logScale()"
                    (cdkMenuItemTriggered)="setScale('linear')"
                  >
                    <span class="check">{{ logScale() ? '' : '✓' }}</span>Linear
                  </button>
                  <button
                    class="menu-item"
                    cdkMenuItemRadio
                    [cdkMenuItemChecked]="logScale()"
                    (cdkMenuItemTriggered)="setScale('log')"
                  >
                    <span class="check">{{ logScale() ? '✓' : '' }}</span>Log
                    <span class="faint key">small and big alike</span>
                  </button>
                }
                @if (splittable() && !heatMode()) {
                  <div class="menu-sep"></div>
                  <div class="menu-label">Several workflows</div>
                  <button
                    class="menu-item"
                    cdkMenuItemRadio
                    [cdkMenuItemChecked]="!stacked()"
                    (cdkMenuItemTriggered)="setLayout('split')"
                  >
                    <span class="check">{{ stacked() ? '' : '✓' }}</span>One chart each
                  </button>
                  <button
                    class="menu-item"
                    cdkMenuItemRadio
                    [cdkMenuItemChecked]="stacked()"
                    (cdkMenuItemTriggered)="setLayout('stack')"
                  >
                    <span class="check">{{ stacked() ? '✓' : '' }}</span>Stacked in one chart
                  </button>
                }
              </div>
            </ng-template>
          </div>
        </div>
        <div class="chart-body">
          @if (error(); as e) {
            <div class="error-box">{{ e }}</div>
          } @else if (heatMode()) {
            @if (heat().length) {
              <app-workflow-heatmap
                [rows]="heat()"
                [dayBefore]="!daily()"
                [changes]="heatChanges()"
                (pick)="pickWf($event)"
                (cell)="drillInto($event.workflow, $event.range)"
              />
            } @else {
              <div class="skeleton" style="height: 120px"></div>
            }
          } @else if (multiples().length) {
            <div class="multiples">
              @for (m of multiples(); track m.label) {
                <div class="multiple">
                  <div class="m-head">
                    @if (m.other) {
                      <span class="m-name muted">
                        <span class="dot" style="background: var(--s-other)"></span>Other workflows
                      </span>
                    } @else {
                      <button
                        class="m-name data"
                        [title]="'Show only ' + m.label"
                        (click)="pickWf(m.label)"
                      >
                        <span class="dot" [style.background]="workflowVar(m.label)"></span
                        >{{ m.label }}
                      </button>
                    }
                    <span class="m-total mono">{{ fmt(m.total) }}</span>
                    @if (m.change; as c) {
                      <span
                        class="change"
                        [class.up]="c.tone === 'up'"
                        [class.down]="c.tone === 'down'"
                        [title]="c.title.replace('usually', previousText() + ':')"
                        >{{ c.label }}</span
                      >
                    }
                  </div>
                  <app-time-chart
                    [data]="m.data"
                    [height]="130"
                    [usual]="m.usual"
                    [scale]="logScale() ? 'log' : 'linear'"
                    (bucketClick)="drillInto(m.other ? null : m.label, $event)"
                    (rangeSelect)="zoom($event)"
                  />
                </div>
              }
            </div>
          } @else if (chart(); as c) {
            <app-time-chart
              [data]="c"
              [height]="260"
              [usual]="usual()"
              [scale]="logScale() ? 'log' : 'linear'"
              (bucketClick)="drill($event)"
              (rangeSelect)="zoom($event)"
            />
            <div class="legend">
              @for (id of legendWorkflows(); track id) {
                <button
                  class="item data"
                  [class.off]="!isWorkflowActive(id)"
                  (click)="toggleWf(id)"
                  [title]="
                    isWorkflowActive(id)
                      ? 'Click to hide ' + id + ' from the graph'
                      : 'Click to add ' + id + ' to the graph'
                  "
                >
                  <span class="dot" [style.background]="workflowVar(id)"></span>{{ id }}
                </button>
              }
              @if (hasOtherSeries()) {
                <span class="item muted"
                  ><span class="dot" style="background: var(--s-other)"></span>Other</span
                >
              }
            </div>
          } @else {
            <div class="skeleton" style="height: 260px"></div>
          }
          <p class="caption faint">{{ eventsText() }}</p>
        </div>
      </section>

      @if (heatMode()) {
        <p class="pick-hint faint">
          Pick a workflow to see its sources, categories and log lines.
        </p>
      } @else {
      @if (shownTab() === 'rows') {
        <h2 class="level">Log lines</h2>
      } @else {
        <div class="breakdown">
          <span class="muted">Break down by</span>
          <div class="seg" appSegPill role="tablist" aria-label="Break down by">
            <button
              role="tab"
              [class.on]="shownTab() === 'terminals'"
              [attr.aria-selected]="shownTab() === 'terminals'"
              (click)="setTab('terminals')"
            >
              Sources
            </button>
            @if (hasCategories() !== false || shownTab() === 'categories') {
              <button
                role="tab"
                [class.on]="shownTab() === 'categories'"
                [attr.aria-selected]="shownTab() === 'categories'"
                (click)="setTab('categories')"
              >
                Categories
              </button>
            }
          </div>
          <button class="text-btn to-rows" (click)="setTab('rows')">Log lines ›</button>
        </div>
      }

      @if (shownTab() === 'terminals') {
        <section class="panel terminals">
          <div class="panel-head">
            <h2>Sources <span class="faint hint">unusual first, then by events</span></h2>
            <input
              class="input small mono"
              type="search"
              placeholder="Find a source…"
              aria-label="Find a source"
              [value]="terminalQuery()"
              (input)="terminalQuery.set($any($event.target).value)"
            />
          </div>
          <ol class="rank">
            @for (r of terminalList().items; track r.label) {
              <li>
                <button (click)="setTerminal(r.label)" [disabled]="r.label === 'Other' || !!t()">
                  <span class="name">{{ r.label }}</span>
                  <span class="mono num">{{ fmt(r.total) }}</span>
                  <span class="bar"
                    ><span [style.width.%]="r.share * 100" [style.background]="r.color"></span
                  ></span>
                  <span class="cmp">
                    @if (r.cmp; as c) {
                      <span
                        class="change"
                        [class.up]="c.tone === 'up'"
                        [class.down]="c.tone === 'down'"
                        [title]="c.title.replace('usually', previousText() + ':')"
                        >{{ c.label }}</span
                      >
                    }
                  </span>
                </button>
              </li>
            } @empty {
              @if (terminalsLoading()) {
                @for (i of [1, 2, 3, 4, 5, 6]; track i) {
                  <li class="skeleton" style="height: 34px; margin: 6px 16px"></li>
                }
              } @else {
                <li class="muted none">
                  {{ terminalQuery() ? 'No listed source matches.' : 'No events in this range.' }}
                </li>
              }
            }
          </ol>
          @if (terminalList().expandable || hasOtherTerminals()) {
            <div class="more">
              @if (terminalList().expandable) {
                <button class="btn small" (click)="allTerminals.set(!allTerminals())">
                  @if (allTerminals()) {
                    Show top <span class="data">10</span>
                  } @else {
                    Show all <span class="data">{{ ranked().length }}</span>
                  }
                </button>
              }
              @if (hasOtherTerminals()) {
                <span class="faint hint">Under 3 days, only the biggest sources are listed.</span>
              }
            </div>
          }
        </section>
      }

      @if (shownTab() === 'categories' && hasCategories() === false) {
        <section class="panel empty-state fade-in">
          <h2>No categories here</h2>
          <p class="muted">
            Categories rank the values of a field, such as error codes or levels. A workflow counts
            them only when its config has a <span class="mono">categories</span> block, and
            {{ singleWorkflow() ?? 'the shown workflows' }} counted none in this range.
          </p>
          <a class="btn small" [routerLink]="configLink()">Open the workflow config</a>
        </section>
      }

      <div [hidden]="shownTab() !== 'rows'">
        <div class="rows-bar">
          <input
            class="input search"
            type="search"
            placeholder="Search log lines…"
            aria-label="Search log lines by text"
            [value]="q() ?? ''"
            (input)="onSearch($any($event.target).value)"
          />
          @if (selectedWorkflows().length > 1) {
            <span class="muted note">
              Log lines come from all workflows: they can be filtered by only one workflow at a
              time.
            </span>
          }
        </div>
        @if (shownTab() === 'rows') {
          <app-rows-table
            [workflow]="singleWorkflow()"
            [terminal]="t()"
            [from]="range().from"
            [to]="range().to"
            [text]="q()?.trim() ?? ''"
            [selected]="row()"
            [attrs]="rowAttrs()"
            (open)="openRow($event)"
          />
        }
      </div>
      }
    } @else {
      @if (hasRules() === false) {
        <section class="panel empty-state fade-in">
          <h2>No rules here</h2>
          <p class="muted">{{ noRulesText() }}</p>
          <a class="btn small" [routerLink]="configLink()">Open the workflow config</a>
        </section>
      }
    }

    <app-category-panel
      [workflows]="selectedWorkflows()"
      [range]="range()"
      [daily]="daily()"
      [category]="category()"
      [terminalFiltered]="!!t()"
      [scale]="logScale() ? 'log' : 'linear'"
      [shown]="events() && !heatMode() && shownTab() === 'categories'"
      (available)="hasCategories.set($event)"
      (pick)="setCategory($event.name, $event.value)"
      (drill)="drill($event)"
      (zoom)="zoom($event)"
    />

    <app-rules-panel
      [workflows]="selectedWorkflows()"
      [range]="range()"
      [daily]="daily()"
      [rule]="rulePick()"
      [outcome]="outcomePick()"
      [terminal]="t()"
      [scale]="logScale() ? 'log' : 'linear'"
      [shown]="!events()"
      [measure]="measure() === 'duration' ? 'duration' : 'outcomes'"
      [previousText]="previousText()"
      [flowsOpen]="shownTab() === 'rows'"
      (measureChange)="navigate({ measure: $event === 'duration' ? 'duration' : null })"
      (available)="hasRules.set($event)"
      (opened)="openedRule.set($event)"
      (pick)="setRule($event)"
      (drill)="drill($event)"
      (zoom)="zoom($event)"
    >
      <app-pin [options]="pins()" />
    </app-rules-panel>

    @if (!events() && shownTab() === 'rows' && tableRule(); as r) {
      <div #flows class="flows">
        <app-rows-table
          [workflow]="r.workflow"
          [rule]="r.name"
          [terminal]="t()"
          [from]="range().from"
          [to]="range().to"
          text=""
          [selected]="row()"
          [attrs]="ruleAttrs()"
          (open)="openRow($event)"
        />
      </div>
    }

    @if (row(); as id) {
      <app-row-drawer
        [rowId]="id"
        (closed)="openRow(undefined)"
        (showTerminal)="setTerminal($event)"
      />
    }
  `,
  styles: `
    .pick-hint {
      margin: 16px 0 0;
      font-size: 13px;
    }
    .head {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .sub {
      margin: 0;
      font-family: var(--ub-mono);
      font-size: 12.5px;
    }
    .live {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 24px;
      margin-left: 10px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      font-family: var(--ub-font);
      font-size: 12px;
      color: var(--fg-2);
      cursor: pointer;
    }
    .controls {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .filter-bar {
      position: sticky;
      top: 56px;
      z-index: 9;
      margin: 6px -4px 0;
      padding: 8px 4px;
      background: var(--bg);
    }
    .terminal {
      width: 140px;
    }
    .reset {
      margin-left: auto;
    }
    /* Events | Flows: the two things to explore, each with what it answers. */
    .views {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
      margin: 12px 0 0;
    }
    .views button {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 10px 16px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      color: var(--fg-2);
      text-align: left;
      cursor: pointer;
      transition:
        border-color var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }
    .views button:hover {
      color: var(--fg);
      border-color: var(--line-strong);
    }
    .views button.on {
      color: var(--fg);
      border-color: var(--fg);
      box-shadow: var(--shadow-card);
    }
    .view-name {
      font-size: 15px;
      font-weight: 500;
    }
    .view-sub {
      font-size: 12px;
      color: var(--fg-3);
    }
    .views button.dim .view-name {
      opacity: 0.55;
    }
    .rows-bar {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 16px;
    }
    .rows-bar .search {
      flex: 0 1 360px;
    }
    .rows-bar + app-rows-table {
      display: block;
      margin-top: 12px;
    }
    .empty-state {
      margin-top: 16px;
      padding: 16px;
    }
    .empty-state h2 {
      margin: 0 0 6px;
    }
    .empty-state p {
      margin: 0 0 12px;
      max-width: 70ch;
    }
    .flows {
      margin-top: 16px;
      scroll-margin-top: 120px;
    }
    .dates {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .older {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      margin: 0 0 12px;
      padding: 10px 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      font-size: 13px;
      color: var(--fg-2);
    }
    .older b {
      color: var(--fg);
      font-weight: 500;
    }
    .custom-range {
      padding: 0 4px;
      border: 0;
      background: none;
      color: var(--fg-2);
      font: inherit;
      font-size: 12.5px;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
      cursor: pointer;
    }
    .custom-range:hover {
      color: var(--fg);
    }
    .input.date {
      width: auto;
      padding: 0 8px;
      font-size: 12px;
    }
    .trail {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 4px 6px;
      margin-top: 8px;
      font-size: 13px;
    }
    .trail a,
    .trail button {
      padding: 0;
      border: 0;
      background: none;
      color: var(--fg-2);
      font: inherit;
      text-decoration: none;
      cursor: pointer;
    }
    .trail a:hover,
    .trail button:hover {
      color: var(--fg);
      text-decoration: underline;
    }
    .trail .mono {
      font-family: var(--ub-mono);
      font-size: 12.5px;
    }
    .trail .here {
      color: var(--fg);
      font-weight: 500;
    }
    .trail .sep {
      color: var(--fg-3);
    }
    .hint {
      font-size: 12px;
      font-weight: 400;
      color: var(--fg-3);
    }
    .terminals .rank button {
      grid-template-columns: minmax(72px, 28%) minmax(0, 1fr) minmax(72px, auto) 52px;
      grid-template-areas: 'name bar num cmp';
    }
    .terminals .cmp {
      grid-area: cmp;
      text-align: right;
    }
    .terminals .change {
      font-size: 11.5px;
      padding: 1px 6px;
    }
    .terminals {
      margin-top: 16px;
    }
    .terminals .rank {
      max-height: none;
    }
    .none {
      padding: 10px 16px;
    }
    .more {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 16px;
      border-top: 1px solid var(--line);
    }
    .note {
      font-size: 12.5px;
    }
    .chart-body {
      padding: 12px 16px 14px;
    }
    .multiples {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(100%, 340px), 1fr));
      gap: 14px 20px;
      margin-bottom: 12px;
    }
    .m-head {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 4px;
      font-size: 13px;
    }
    .m-name {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      margin-right: auto;
      padding: 0;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      cursor: pointer;
    }
    button.m-name:hover {
      text-decoration: underline;
    }
    .legend .item.off {
      text-decoration: line-through;
    }
    @media (max-width: 640px) {
      .filter-bar {
        position: static;
      }
      .drill-hint {
        display: none;
      }
    }
  `,
})
export class GraphsPage {
  // Bound from the URL's query parameters.
  readonly wf = input<string>();
  readonly t = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();
  readonly range_ = input<string>(undefined, { alias: 'range' });
  readonly row = input<string>();
  readonly cat = input<string>();
  readonly scale = input<string>();
  /** `stack`: several workflows in one stacked chart; otherwise one small chart each. */
  readonly layout = input<string>();
  readonly q = input<string>();
  readonly tab = input<string>();
  /** A rule, `<workflow>:<name>`: the Rules tab opens it and the Rows tab lists its instances. */
  readonly rule = input<string>();
  /** An outcome of the rule's instances, for the Rows tab. */
  readonly outcome = input<string>();
  /** Flows' chart: `duration`, or the outcomes (the default, left out). */
  readonly measure = input<string>();

  /** `flows` for the Flows view; Events otherwise. */
  readonly view = input<string>();
  protected readonly events = computed(() => this.view() !== 'flows');

  /** Set by the Categories panel: there are categories to show; null until it knows. */
  protected readonly hasCategories = signal<boolean | null>(null);
  /** Set by the Rules panel: the shown workflows have rules; null until it knows. */
  protected readonly hasRules = signal<boolean | null>(null);
  protected readonly shownTab = computed(() => activeTab(this.tab()));
  /** The rule the Rules panel has open: the picked one, or its first. */
  protected readonly openedRule = signal<RulePick | undefined>(undefined);
  private readonly flowsEl = viewChild<ElementRef<HTMLElement>>('flows');
  protected readonly rulePick = computed(() => parseRule(this.rule()));
  /** What "Pin" can keep from this view as a dashboard tile. */
  protected readonly pins = computed(() =>
    pinOptions({
      workflows: this.selectedWorkflows(),
      terminal: this.t(),
      preset: this.preset(),
      ...(this.zoomed() ? { from: this.range().from, to: this.range().to } : {}),
      view: this.events() ? 'events' : 'flows',
      category: this.category()?.name,
      rule: this.tableRule(),
    }),
  );
  /** The breadcrumb: where the drill-down is, each level a link back up (graphs/view.ts). */
  protected readonly trail = computed(() =>
    crumbs({
      workflows: this.selectedWorkflows(),
      flows: !this.events(),
      rule: this.tableRule(),
      outcome: this.outcomePick(),
      terminal: this.t(),
      category: this.category(),
      rows: this.shownTab() === 'rows',
      search: this.q()?.trim() || undefined,
    }),
  );
  /** The rule whose flows the table lists. */
  protected readonly tableRule = computed(() => this.rulePick() ?? this.openedRule());
  protected readonly outcomePick = computed(() => {
    const o = this.outcome();
    return this.rulePick() && isOutcome(o) ? o : undefined;
  });
  /** The rule rows' attribute filter for a picked outcome. */
  protected readonly ruleAttrs = computed(() => {
    const o = this.outcomePick();
    return o ? { outcome: o } : undefined;
  });

  protected readonly datesOpen = signal(false);
  /**
   * When the shown range has no events at all (old logs), where the newest data is: the same length of time, up to
   * the newest day with data. Explore never moves there on its own; the notice offers it.
   */
  private readonly olderWindow = resource({
    params: () => {
      const c = this.freshChart();
      if (!c || this.total() !== 0) return undefined;
      return { wf: this.wf() ?? '', from: this.range().from, to: this.range().to, v: this.data.version() };
    },
    loader: async ({ params }) => {
      const wfs = parseWorkflows(params.wf);
      const rows =
        wfs.length <= 1
          ? await this.data.totals({ Workflow: wfs[0], By: 'day' })
          : (await Promise.all(wfs.map((id) => this.data.totals({ Workflow: id, By: 'day' })))).flat();
      const win = latestWindow(rows, params.to - params.from);
      return win && win.to <= params.from ? win : null;
    },
  });
  protected readonly older = computed(() => {
    const w = this.olderWindow.value();
    if (!w || !this.freshChart() || this.total() !== 0) return null;
    const preset = PRESETS.find((p) => p.id === this.preset());
    const names: Record<string, string> = {
      '24h': 'the last 24 hours',
      '7d': 'the last 7 days',
      '30d': 'the last 30 days',
      '90d': 'the last 90 days',
    };
    return {
      ...w,
      where: this.zoomed() ? 'this range' : (names[preset?.id ?? ''] ?? 'this range'),
      newest: new Date((w.to - 1) * 1000).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      }),
      span: formatRange(w.from, w.to),
    };
  });
  protected readonly terminalQuery = signal('');
  protected readonly allTerminals = signal(false);
  private searchTimer?: ReturnType<typeof setTimeout>;

  protected readonly logScale = computed(() => this.scale() === 'log');
  /** The category filter: a name narrows the Categories panel; a value also filters the rows. */
  protected readonly category = computed(() => parseCategory(this.cat()));
  /** The rows' attribute filter for a picked category value. */
  protected readonly rowAttrs = computed(() => {
    const c = this.category();
    return c?.value ? { [c.name]: c.value } : undefined;
  });

  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  protected readonly presets = PRESETS;
  protected readonly color = seriesVar;

  /** Now, fixed per navigation, so a view doesn't shift while it loads. */
  private readonly now = signal(Math.floor(Date.now() / 1000));

  protected readonly live = inject(LiveService);
  readonly liveParam = input<string>(undefined, { alias: 'live' });
  /** The view reaches the present, so new data can appear in it. */
  protected readonly followsNow = computed(() => this.range().to >= this.now() - 120);
  protected readonly isLive = computed(() => this.followsNow() && this.liveParam() !== 'off');
  protected readonly updatedAt = signal<string | null>(null);

  protected readonly preset = computed(() => this.range_() ?? '30d');
  protected readonly zoomed = computed(() => !!this.from() && !!this.to());
  protected readonly range = computed(() =>
    resolveRange(this.from(), this.to(), this.preset(), this.now()),
  );
  protected readonly daily = computed(() => this.range().to - this.range().from >= DAILY_FROM);
  protected readonly rangeText = computed(() => formatRange(this.range().from, this.range().to));
  /** The range is whole UTC days, so the two date inputs show it exactly. */
  protected readonly wholeDays = computed(
    () => this.range().from % DAY === 0 && this.range().to % DAY === 0,
  );
  protected readonly fromDate = computed(() => dateParam(this.range().from));
  protected readonly toDate = computed(() =>
    dateParam(Math.max(this.range().from, this.range().to - 1)),
  );

  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  protected readonly allWorkflowIds = computed(() =>
    (this.workflows.value() ?? []).map((w) => w.id).sort((a, b) => a.localeCompare(b)),
  );
  protected readonly selectedWorkflows = computed(() => parseWorkflows(this.wf()));
  protected readonly singleWorkflow = computed(() =>
    this.selectedWorkflows().length === 1 ? this.selectedWorkflows()[0] : undefined,
  );

  /** The workflows on the chart: the picked subset, or all of them, one colored series each. */
  private readonly shownWorkflows = computed(() => {
    const sel = this.selectedWorkflows();
    if (sel.length) return sel;
    return this.workflows.hasValue() ? this.allWorkflowIds() : undefined;
  });

  /** All known workflows (configured, selected, or seen in the histogram), in stable sorted order. */
  private readonly knownWorkflowIds = computed(() =>
    collectWorkflowIds(
      this.allWorkflowIds(),
      this.selectedWorkflows(),
      !this.daily() && this.histogram.hasValue()
        ? this.histogram
            .value()
            .series.map((s) => s.key)
            .filter((k): k is string => !!k)
        : [],
    ),
  );

  /** Stable color token per workflow so hiding/adding a workflow never shifts other workflows' colors. */
  private workflowToken(id: string): string {
    const all = this.knownWorkflowIds();
    const idx = all.indexOf(id);
    return seriesToken(idx >= 0 ? idx : 0, Math.max(2, all.length));
  }

  protected workflowVar(id: string): string {
    return `var(${this.workflowToken(id)})`;
  }

  protected isWorkflowActive(id: string): boolean {
    const sel = this.selectedWorkflows();
    return sel.length === 0 || sel.includes(id);
  }

  protected readonly legendWorkflows = computed(() => this.knownWorkflowIds());

  protected readonly hasOtherSeries = computed(
    () => this.chart()?.series.some((s) => s.other) ?? false,
  );

  /** Per workflow and day, from the summaries (long ranges). */
  private readonly totals = resource({
    params: () => {
      const wfs = this.shownWorkflows();
      return this.daily() && wfs
        ? { wfs, t: this.t(), v: this.data.version(), ...this.range() }
        : undefined;
    },
    loader: ({ params }) =>
      Promise.all(
        params.wfs.map(async (wf) => ({
          label: wf,
          totals: await this.data.totals({
            Workflow: wf,
            Terminal: params.t,
            From: isoParam(params.from),
            To: isoParam(params.to),
            By: 'day',
          }),
        })),
      ),
  });

  /** Per terminal, from the summaries (long ranges), for the side list. */
  private readonly terminalTotals = resource({
    params: () =>
      this.daily()
        ? { wfs: this.selectedWorkflows(), t: this.t(), v: this.data.version(), ...this.range() }
        : undefined,
    loader: async ({ params }) => {
      if (params.wfs.length <= 1) {
        return this.data.totals({
          Workflow: params.wfs[0],
          Terminal: params.t,
          From: isoParam(params.from),
          To: isoParam(params.to),
          By: 'terminal',
        });
      }
      const lists = await Promise.all(
        params.wfs.map((wf) =>
          this.data.totals({
            Workflow: wf,
            Terminal: params.t,
            From: isoParam(params.from),
            To: isoParam(params.to),
            By: 'terminal',
          }),
        ),
      );
      const byTerminal = new Map<string, number>();
      for (const list of lists) {
        for (const r of list) {
          const key = r.terminal ?? '';
          byTerminal.set(key, (byTerminal.get(key) ?? 0) + Number(r.matched));
        }
      }
      return Array.from(byTerminal, ([terminal, matched]) => ({ terminal, matched, runs: 0 }));
    },
  });

  /**
   * Per bucket and workflow, from the rows (short ranges). With all workflows, one request each, so every workflow
   * has its own row in the heatmap and none is lumped into "Other".
   */
  private readonly histogram = resource({
    params: () => {
      const wfs = this.selectedWorkflows().length ? this.selectedWorkflows() : this.shownWorkflows();
      return this.daily() || !wfs
        ? undefined
        : { wfs, t: this.t(), v: this.data.version(), ...this.range() };
    },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        Buckets: bucketsFor(window.innerWidth),
      };
      if (params.wfs.length === 0) {
        return this.data.histogram({ ...base, By: 'workflow', MaxSeries: 8 });
      }
      const parts = await Promise.all(
        params.wfs.map(async (wf) => ({
          label: wf,
          histogram: await this.data.histogram({ ...base, Workflow: wf, By: '', MaxSeries: 1 }),
        })),
      );
      return mergeHistograms(parts);
    },
  });

  /** Every terminal's total for the side list (short ranges): the histogram can only hold a few series. */
  private readonly ranking = resource({
    params: () =>
      this.daily()
        ? undefined
        : { wfs: this.selectedWorkflows(), t: this.t(), v: this.data.version(), ...this.range() },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        Buckets: 1,
        By: 'terminal' as const,
        MaxSeries: 20,
      };
      if (params.wfs.length <= 1) {
        return this.data.histogram({ ...base, Workflow: params.wfs[0] });
      }
      const parts = await Promise.all(
        params.wfs.map((wf) => this.data.histogram({ ...base, Workflow: wf })),
      );
      const totals = new Map<string | null, number>();
      for (const h of parts) {
        for (const s of h.series) {
          totals.set(s.key, (totals.get(s.key) ?? 0) + s.total);
        }
      }
      const series = Array.from(totals, ([key, total]) => ({
        key,
        total,
        counts: new Float64Array([total]),
      }));
      return {
        x: parts[0].x,
        bucketSeconds: parts[0].bucketSeconds,
        total: series.reduce((a, s) => a + s.total, 0),
        series,
      };
    },
  });

  protected readonly error = computed(() => {
    const e = this.daily() ? this.totals.error() : this.histogram.error();
    return e
      ? 'The data could not be loaded. ' + ((e as { message?: string }).message ?? '')
      : null;
  });

  private readonly freshChart = computed<ChartData | undefined>(() => {
    let c: ChartData | undefined;
    if (this.daily()) {
      c = this.totals.hasValue() ? dailyChart(this.totals.value(), this.range()) : undefined;
    } else {
      c = this.histogram.hasValue() ? histogramChart(this.histogram.value()) : undefined;
    }
    if (!c) return undefined;
    return {
      ...c,
      series: c.series.map((s) =>
        s.other ? s : { ...s, colorToken: this.workflowToken(s.label) },
      ),
    };
  });

  /** Keep the previous chart visible while the next view loads so toggling workflows never flashes a skeleton or unmounts the legend. */
  protected readonly chart = linkedSignal<ChartData | undefined, ChartData | undefined>({
    source: this.freshChart,
    computation: (next, prev) => next ?? prev?.value,
  });

  /**
   * Explore with all workflows (and more than one): a heatmap, one row per workflow against its own usual, instead
   * of one chart each and a sum that has no meaning (docs/plans/data-viz-simplification.md, D3).
   */
  protected readonly heatMode = computed(
    () => this.selectedWorkflows().length === 0 && this.allWorkflowIds().length > 1,
  );
  /**
   * Under 3 days, the heatmap compares each cell with the same time the day before (graphs/heatmap.ts), so the
   * daily rhythm does not look unusual: the same buckets, one day earlier, one request per workflow.
   */
  private readonly dayBefore = resource({
    params: () => {
      const wfs = this.shownWorkflows();
      return this.heatMode() && !this.daily() && wfs
        ? { wfs, t: this.t(), v: this.data.version(), ...this.range() }
        : undefined;
    },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from - DAY),
        To: isoParam(params.to - DAY),
        Buckets: bucketsFor(window.innerWidth),
      };
      const parts = await Promise.all(
        params.wfs.map(async (wf) => ({
          label: wf,
          histogram: await this.data.histogram({ ...base, Workflow: wf, By: '', MaxSeries: 1 }),
        })),
      );
      return histogramChart(mergeHistograms(parts));
    },
  });
  protected readonly heat = computed(() => {
    const c = this.chart();
    if (!this.heatMode() || !c) return [];
    if (this.daily()) return heatRows(c);
    // Wait for the day before, so the cells do not flash red against the wrong usual.
    return this.dayBefore.hasValue() ? heatRows(c, this.dayBefore.value()) : [];
  });
  /** Each workflow's events against the period before, for the heatmap's last column. */
  protected readonly heatChanges = computed(() => {
    const before = this.previousKept()?.by ?? null;
    const out = new Map<string, Comparison | null>();
    if (!before) return out;
    for (const r of this.heat()) {
      const b = before.get(r.label);
      out.set(r.label, b === undefined ? null : compareToUsual(r.total, b));
    }
    return out;
  });

  protected readonly stacked = computed(() => this.layout() === 'stack');
  /** More than one workflow on the chart, so it can be split into one chart each. */
  protected readonly splittable = computed(() => (this.chart()?.series.length ?? 0) > 1);
  /** One small chart per workflow, each with its own scale and its change on the period before. */
  protected readonly multiples = computed(() => {
    const c = this.chart();
    if (!c || this.stacked()) return [];
    const before = this.previousKept()?.by ?? null;
    return splitChart(c).map((m) => {
      const b = before?.get(m.other ? '' : m.label);
      return {
        ...m,
        change: b === undefined ? null : compareToUsual(m.total, b),
        // Each small chart has its own scale, so its own usual day.
        usual: this.daily() && !m.other ? usualBand(m.data.series[0]?.counts ?? []) : null,
      };
    });
  });

  /**
   * The usual day behind one workflow's chart (charts/usual.ts), from the days on screen: only for days (under 3 days
   * it would need a usual per hour of the day), and only for one series (a stack of workflows has no one usual).
   */
  protected readonly usual = computed(() => {
    const c = this.chart();
    if (!this.daily() || !c || c.series.length !== 1 || c.series[0].other) return null;
    return usualBand(c.series[0].counts);
  });

  protected readonly total = computed(() => {
    const c = this.chart();
    return c ? c.series.reduce((sum, s) => sum + s.counts.reduce((a, b) => a + b, 0), 0) : null;
  });

  /** Heatmap rows with at least one cell far above their usual. */
  protected readonly unusualCount = computed(() => this.heat().filter((r) => r.score > 0).length);
  /** " from 12 sources" for the lead sentence; empty while loading or with one source picked. */
  protected readonly sourceText = computed(() => {
    const n = this.terminalsWithMatches();
    if (!n || this.t()) return '';
    return ` from ${n} ${n === '1' ? 'source' : 'sources'}`;
  });

  /** The same length of time just before the range, for "vs the period before". */
  private readonly previousRange = computed(() => {
    const { from, to } = this.range();
    return { from: from - (to - from), to: from };
  });

  /** The events of the period before: summaries for long ranges, one histogram bucket otherwise. */
  private readonly previous = resource({
    params: () => {
      const wfs = this.shownWorkflows();
      return wfs
        ? { wfs, daily: this.daily(), t: this.t(), v: this.data.version(), ...this.previousRange() }
        : undefined;
    },
    loader: async ({ params }) => {
      const base = { Terminal: params.t, From: isoParam(params.from), To: isoParam(params.to) };
      if (params.daily) {
        const lists = await Promise.all(
          params.wfs.map((wf) => this.data.totals({ ...base, Workflow: wf, By: 'day' })),
        );
        return byWorkflow(
          params.wfs.map((wf, i) => [wf, lists[i].reduce((sum, r) => sum + Number(r.matched), 0)]),
        );
      }
      if (!params.wfs.length) {
        // All workflows: one bucket, split by workflow like the chart (the rest is "Other", keyed '').
        const h = await this.data.histogram({ ...base, Buckets: 1, By: 'workflow', MaxSeries: 8 });
        return byWorkflow(h.series.map((s) => [s.key ?? '', s.total]));
      }
      const hs = await Promise.all(
        params.wfs.map((wf) =>
          this.data.histogram({ ...base, Workflow: wf, Buckets: 1, By: '', MaxSeries: 1 }),
        ),
      );
      return byWorkflow(params.wfs.map((wf, i) => [wf, hs[i].total]));
    },
  });
  /** Each source's events in the period before, to rank the sources by how far they moved. */
  private readonly previousTerminals = resource({
    params: () =>
      this.events() && !this.heatMode()
        ? {
            wfs: this.selectedWorkflows(),
            daily: this.daily(),
            t: this.t(),
            v: this.data.version(),
            ...this.previousRange(),
          }
        : undefined,
    loader: async ({ params }) => {
      const base = { Terminal: params.t, From: isoParam(params.from), To: isoParam(params.to) };
      const wfs: (string | undefined)[] = params.wfs.length ? params.wfs : [undefined];
      const out = new Map<string, number>();
      const add = (key: string, n: number) => out.set(key, (out.get(key) ?? 0) + n);
      // Under 3 days only the 20 biggest sources are listed: one missing from the list may still have had events.
      let complete = true;
      await Promise.all(
        wfs.map(async (wf) => {
          if (params.daily) {
            for (const r of await this.data.totals({ ...base, Workflow: wf, By: 'terminal' }))
              add(r.terminal ?? '', Number(r.matched));
          } else {
            const h = await this.data.histogram({
              ...base,
              Workflow: wf,
              Buckets: 1,
              By: 'terminal',
              MaxSeries: 20,
            });
            for (const x of h.series) {
              if (x.key) add(x.key, x.total);
              else if (x.total > 0) complete = false;
            }
          }
        }),
      );
      return { by: out, complete };
    },
  });
  /** The period before, kept while the next one loads, so the comparisons do not blink on each live refresh. */
  private readonly previousKept = linkedSignal<
    { total: number; by: Map<string, number> } | undefined,
    { total: number; by: Map<string, number> } | null
  >({
    source: () => (this.previous.hasValue() ? this.previous.value() : undefined),
    computation: (next, prev) => next ?? prev?.value ?? null,
  });
  private readonly previousTerminalsKept = linkedSignal<
    { by: Map<string, number>; complete: boolean } | undefined,
    { by: Map<string, number>; complete: boolean } | null
  >({
    source: () => (this.previousTerminals.hasValue() ? this.previousTerminals.value() : undefined),
    computation: (next, prev) => next ?? prev?.value ?? null,
  });
  protected readonly previousTotal = computed(() =>
    this.previousKept()?.total ?? null,
  );
  /** "1.2×" the period before, grey unless far off; null while loading or when there was nothing before. */
  protected readonly change = computed(() => {
    const now = this.total();
    const before = this.previousTotal();
    return now === null || before === null ? null : compareToUsual(now, before);
  });
  protected readonly previousText = computed(() => {
    const { from, to } = this.range();
    const days = (to - from) / DAY;
    if (Number.isInteger(days)) return days === 1 ? 'the day before' : `the ${days} days before`;
    return `the ${widthLabel(to - from)} before`;
  });

  /** What one bar of the Events chart is, in plain words. */
  protected readonly eventsText = computed(() => {
    const one = this.singleWorkflow();
    const bucket = this.bucketLabel();
    const per = bucket === '…' ? '' : ` per ${bucket}`;
    const band = this.usual() ? ' The grey band is the usual day: the middle half of the days shown, the dashed line their median.' : '';
    if (one) return `Each bar counts the log lines that matched ${one}${per}.${band}`;
    if (this.heatMode())
      return `One row per workflow, one cell${per}. Each cell is that workflow's events against ${this.daily() ? 'its own usual day' : 'the same time the day before'}, so a small workflow's spike shows as clearly as a big one's.`;
    return this.stacked()
      ? `Each bar counts the log lines each workflow matched${per}, one color per workflow, stacked.`
      : `One chart per workflow, each with its own scale. Each bar counts the log lines that workflow matched${per}.${this.daily() ? ' The grey band is that workflow\'s usual day: the middle half of the days shown, the dashed line their median.' : ''}`;
  });

  protected readonly noRulesText = computed(() => {
    const one = this.singleWorkflow();
    return (
      (one ? `${one} has no rules. ` : 'None of the shown workflows has rules. ') +
      'A rule follows a flow, such as one request, through its log lines and tells whether it ' +
      'completed and how long it took. Rules are set in the workflow config.'
    );
  });

  /** The workflow's config, or the list of workflows. */
  protected readonly configLink = computed(() => {
    const one = this.singleWorkflow();
    return one ? ['/settings/workflows', one] : ['/settings/workflows'];
  });

  protected readonly ranked = computed<Ranked[]>(() => {
    let list: { label: string; total: number }[] = [];
    if (this.daily() && this.terminalTotals.hasValue()) {
      list = this.terminalTotals
        .value()
        .map((r) => ({ label: r.terminal ?? '', total: Number(r.matched) }));
    } else if (!this.daily() && this.ranking.hasValue()) {
      list = this.ranking.value().series.map((s) => ({ label: s.key ?? 'Other', total: s.total }));
    }
    const before = this.previousTerminalsKept();
    const withCmp = list
      .filter((x) => x.total > 0)
      .map((x) => {
        const b = before?.by.get(x.label);
        const known = !!before && x.label !== 'Other' && (b !== undefined || before.complete);
        const cmp = known ? compareToUsual(x.total, b ?? 0) : null;
        // How far above the period before, for sorting: only a change past the thresholds counts.
        return { ...x, cmp, lift: cmp?.tone !== 'up' ? 0 : b ? x.total / b : Infinity };
      });
    // Far above the period before first (the furthest first), then the biggest; "Other" (sources past the
    // histogram's series limit) always last.
    withCmp.sort(
      (a, b) =>
        Number(a.label === 'Other') - Number(b.label === 'Other') ||
        b.lift - a.lift ||
        b.total - a.total ||
        a.label.localeCompare(b.label),
    );
    const max = Math.max(1, ...withCmp.map((x) => x.total));
    return withCmp.map(({ lift: _, ...x }) => ({
      ...x,
      share: x.total / max,
      color: x.cmp?.tone === 'up' ? 'var(--danger)' : x.label === 'Other' ? 'var(--s-other)' : 'var(--fg)',
    }));
  });

  protected readonly terminalList = computed(() =>
    listTerminals(this.ranked(), this.terminalQuery(), this.allTerminals()),
  );
  protected readonly hasOtherTerminals = computed(() =>
    this.ranked().some((r) => r.label === 'Other'),
  );
  protected readonly terminalsLoading = computed(() =>
    this.daily() ? this.terminalTotals.isLoading() : this.ranking.isLoading(),
  );

  protected readonly knownTerminals = computed(() =>
    this.ranked()
      .map((r) => r.label)
      .filter((l) => l && l !== 'Other'),
  );

  /** With "Other" in the list (the histogram's series limit), the count is a lower bound. */
  protected readonly terminalsWithMatches = computed(() => {
    const list = this.ranked();
    if (!list.length) return null;
    const named = list.filter((r) => r.label !== 'Other').length;
    return named === list.length ? numberFormat.format(named) : `${named}+`;
  });

  protected readonly bucketLabel = computed(() => {
    if (this.daily()) return 'day';
    return this.histogram.hasValue() ? widthLabel(this.histogram.value().bucketSeconds) : '…';
  });

  protected fmt(n: number | null): string {
    return n === null ? '—' : numberFormat.format(n);
  }

  constructor() {
    // Links from before the two views (tab=rules, or the Rows tab with a rule), and from before Flows was called
    // Transactions (view=transactions), open Flows.
    effect(() => {
      const view = this.view();
      const tab = this.tab();
      const rule = this.rule();
      if (view !== 'flows' && view !== 'events' && exploreView(view, tab, rule) === 'flows') {
        untracked(() =>
          this.router.navigate([], {
            queryParams: { view: 'flows', tab: null },
            queryParamsHandling: 'merge',
            replaceUrl: true,
          }),
        );
      }
    });
    // Refresh when a run finishes, and every 30 s for data that arrives without a work item (cycles).
    let seen = this.live.finished();
    effect(() => {
      const n = this.live.finished();
      if (n !== seen && untracked(() => this.isLive())) untracked(() => this.refresh());
      seen = n;
    });
    const timer = setInterval(() => {
      if (this.isLive() && document.visibilityState === 'visible') this.refresh();
    }, 30_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearTimeout(this.searchTimer);
    });
    effect(() => {
      if (this.isLive()) untracked(() => this.stamp());
    });
  }

  /** Read the view again: a preset slides to now; a fixed range is read again as it is. */
  private refresh(): void {
    if (!this.zoomed()) this.now.set(Math.floor(Date.now() / 1000));
    this.data.invalidate();
    this.stamp();
  }

  private stamp(): void {
    this.updatedAt.set(
      new Date().toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
        timeZone: 'UTC',
      }),
    );
  }

  protected toggleLive(): void {
    this.navigate({ live: this.isLive() ? 'off' : null });
    if (!this.isLive()) this.refresh();
  }

  /** Anything picked beyond the default view. */
  protected readonly filtered = computed(
    () =>
      !!(
        this.wf() ||
        this.t() ||
        this.zoomed() ||
        this.row() ||
        this.range_() ||
        this.cat() ||
        this.rule() ||
        this.q() ||
        this.view()
      ),
  );

  /** Workflow series token of the latest SSE event, used to tint the live oscilloscope ripple. */
  protected readonly liveScopeToken = computed(() => {
    const wf = this.live.work()?.workflowId;
    return wf ? this.workflowToken(wf) : null;
  });

  /** Back to the default view: all workflows, the last 30 days. Kept in history, so Back undoes it. */
  protected reset(): void {
    clearTimeout(this.searchTimer);
    this.datesOpen.set(false);
    this.terminalQuery.set('');
    this.allTerminals.set(false);
    this.now.set(Math.floor(Date.now() / 1000));
    void this.router.navigate([], { queryParams: {} });
  }

  protected setScale(s: 'linear' | 'log'): void {
    this.navigate({ scale: s === 'log' ? 'log' : null });
  }

  protected setWorkflow(wf: string): void {
    this.navigate({ wf: wf || null, from: null, to: null, row: null });
  }

  /** Toggles one workflow on or off in the graph without losing the current time range. */
  protected toggleWf(id: string): void {
    const next = toggleWorkflow(this.selectedWorkflows(), this.knownWorkflowIds(), id);
    this.navigate({ wf: next ? next.join(',') : null, row: null });
  }

  protected setTerminal(t: string | undefined): void {
    if (t === 'Other') return;
    // In Events, a picked terminal leads to its log lines; in Flows the table below follows it.
    this.navigate({ t: t ?? null, row: null, ...(t && this.events() ? { tab: 'rows' } : {}) });
  }

  /** Back up to a level of the breadcrumb. */
  protected goCrumb(c: Crumb): void {
    if (c.params) this.navigate(c.params);
  }

  protected setTab(id: string): void {
    this.navigate({ tab: id === 'terminals' ? null : id });
  }

  /**
   * Switches between Events and Flows. A picked rule belongs to Flows, so Events drops
   * it (Back brings it back); that also keeps an old `tab=rows&rule=…` link meaning Flows.
   */
  protected setView(v: 'events' | 'flows'): void {
    // The open records (log lines or flows) belong to one view: switching closes them.
    if (v === 'events')
      this.navigate({ view: null, rule: null, outcome: null, row: null, tab: null });
    else this.navigate({ view: 'flows', row: null, tab: null });
  }

  /** Searches once typing pauses. */
  protected onSearch(text: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.setSearch(text), 250);
  }

  /** The text only narrows the rows, so searching opens them. */
  protected setSearch(text: string): void {
    clearTimeout(this.searchTimer);
    // Not trimmed: the box shows this value, and must not lose the space before the next word.
    const q = text.trim() ? text : null;
    void this.router.navigate([], {
      queryParams: { q, row: null, ...(q ? { tab: 'rows' } : {}) },
      queryParamsHandling: 'merge',
      // A new search is one history step; further typing changes it in place.
      replaceUrl: !!this.q(),
    });
  }

  protected setPreset(id: string): void {
    this.datesOpen.set(false);
    this.now.set(Math.floor(Date.now() / 1000));
    this.navigate({ range: id === '30d' ? null : id, from: null, to: null, row: null });
  }

  /** Shows a fixed range, e.g. the newest data from the "no events" notice. */
  protected goTo(from: number, to: number): void {
    this.datesOpen.set(false);
    this.navigate({ from: isoParam(from), to: isoParam(to), row: null });
  }

  protected setDateRange(fromDay: string, toDay: string): void {
    const f = Date.parse(`${fromDay}T00:00:00Z`) / 1000;
    const t = Date.parse(`${toDay}T00:00:00Z`) / 1000;
    if (Number.isNaN(f) || Number.isNaN(t)) return;
    const start = Math.min(f, t);
    const end = Math.max(f, t) + DAY;
    this.navigate({ from: isoParam(start), to: isoParam(end), row: null });
  }

  /** One level down: the clicked bucket becomes the range. A day opens its hours; an hour its minutes. */
  protected drill(r: TimeRange): void {
    if (r.to - r.from <= 1) return;
    this.zoom(r);
  }

  protected setLayout(l: 'split' | 'stack'): void {
    this.navigate({ layout: l === 'stack' ? 'stack' : null });
  }
  /** Shows only this workflow. */
  protected pickWf(id: string): void {
    this.navigate({ wf: id, row: null });
  }
  /** A bar of one workflow's chart: that workflow, at that time. */
  protected drillInto(wf: string | null, r: TimeRange): void {
    if (r.to - r.from <= 1) return;
    const from = Math.max(r.from, this.range().from);
    const to = Math.min(r.to, this.range().to);
    if (to - from < 1) return;
    this.navigate({ ...(wf ? { wf } : {}), from: isoParam(from), to: isoParam(to), row: null });
  }
  protected zoom(r: TimeRange): void {
    const from = Math.max(r.from, this.range().from);
    const to = Math.min(r.to, this.range().to);
    if (to - from < 1) return;
    this.navigate({ from: isoParam(from), to: isoParam(to), row: null });
  }

  /** Zooming in stops at a few minutes, the finest the chart shows in detail. */
  protected readonly canZoomIn = computed(() => this.range().to - this.range().from > 3 * 60);
  /** Zooming out stops at the widest preset. */
  protected readonly canZoomOut = computed(() => this.zoomed() || this.preset() !== '90d');

  /** Step in: the range a third as wide, around the same middle. */
  protected zoomIn(): void {
    const { from, to } = this.range();
    const third = (to - from) / 3;
    this.zoom({ from: Math.floor(from + third), to: Math.ceil(to - third) });
  }

  /** Slide the range half its width earlier (-1) or later (1), keeping its width. It stops at now. */
  protected pan(dir: -1 | 1): void {
    const { from, to } = this.range();
    const width = to - from;
    const now = Math.floor(Date.now() / 1000);
    let next = to + dir * Math.round(width / 2);
    if (next > now) next = now;
    this.navigate({ from: isoParam(next - width), to: isoParam(next), row: null });
  }

  /** Back up: the range three times as wide, around the same middle. */
  protected zoomOut(): void {
    const { from, to } = this.range();
    const width = to - from;
    const mid = (from + to) / 2;
    const now = Math.floor(Date.now() / 1000);
    let next = { from: Math.floor(mid - width * 1.5), to: Math.ceil(mid + width * 1.5) };
    if (next.to > now) next = { from: next.from - (next.to - now), to: now };
    if (next.to >= now - DAY && next.to - next.from >= 90 * DAY) {
      this.setPreset('90d');
      return;
    }
    this.navigate({ from: isoParam(next.from), to: isoParam(next.to), row: null });
  }

  protected setCategory(name: string | undefined, value?: string): void {
    this.navigate({
      cat: name ? categoryParam(name, value) : null,
      row: null,
      // A picked value leads to its rows.
      ...(value ? { tab: 'rows' } : {}),
    });
  }

  /** Opens a rule; an outcome, a terminal or "Flows ›" also opens the rule's flows and scrolls to them. */
  protected setRule(f: RuleFilter | undefined): void {
    const list = !!f && (!!f.list || !!f.outcome || f.terminal !== undefined);
    void this.router
      .navigate([], {
        queryParams: {
          view: 'flows',
          rule: f ? ruleParam(f.rule) : null,
          outcome: f?.outcome ?? null,
          row: null,
          tab: list ? 'rows' : null,
          ...(f?.terminal !== undefined ? { t: f.terminal } : {}),
        },
        queryParamsHandling: 'merge',
      })
      .then(() => {
        if (list)
          this.flowsEl()?.nativeElement.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
      });
  }

  protected openRow(id: string | undefined): void {
    this.navigate({ row: id ?? null });
  }

  protected navigate(queryParams: Record<string, string | null>): void {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge' });
  }
}

/** About one bucket per 6 pixels of chart. */
function bucketsFor(viewport: number): number {
  return Math.max(48, Math.min(400, Math.round((viewport - 420) / 6)));
}

/** Events per workflow, and all of them together. */
function byWorkflow(entries: [string, number][]): { total: number; by: Map<string, number> } {
  return { total: entries.reduce((sum, [, n]) => sum + n, 0), by: new Map(entries) };
}
