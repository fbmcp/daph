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
import { DatasetTrendPanel } from './dataset-trend-panel';
import { LensBar, ThenByOption } from './lens-bar';
import { LinesPanel } from './lines-panel';
import { MatrixPanel } from './matrix-panel';
import { ScopeBar } from './scope-bar';
import { TrendPanel } from './trend-panel';
import { Pin } from '../dashboards/pin';
import { pinOptions } from '../dashboards/spec';
import { Comparison, compareToUsual } from '../overview/attention';
import { usualBand } from '../charts/usual';
import { DatasetCards } from './dataset-cards';
import { ComparePanel } from './compare-panel';
import { datasetHeadline } from '../overview/datasets';
import { formatRange } from '../charts/format';
import type { TimeRange } from '../charts/time-chart';
import { seriesToken, seriesVar } from '../charts/palette';
import { FilterState } from '../filters/filter-state';
import { decodeWhere, encodeWhere, exactAttrs, inView } from '../filters/global-filter';
import { DataService } from '../core/data';
import { DataClock } from '../core/data-clock';
import { LiveService } from '../core/live';
import { Me } from '../core/me';
import { UploadDialog } from '../ui/upload-dialog';
import { LiveScope } from '../ui/live-scope';
import { CategoryPanel } from './category-panel';
import { MeasuresPanel } from './measures-panel';
import { QueryWorkbench } from './query-workbench';
import { ViewsRow } from './views-row';
import { dimensionLensId, LensOption, lensOptions } from '../drill/lens';
import { metricParams, scopeChips } from '../drill/drill-state';
import { hasDimensions, hasMeasures, measureOptions } from './measures';
import { RowDrawer } from './row-drawer';
import { TogetherPanel } from './together-panel';
import { RowsTable } from './rows-table';
import { isOutcome, parseRule, RulePick, ruleParam } from './rules';
import { RuleFilter, RulesPanel } from './rules-panel';
import { TerminalsPanel } from './terminals-panel';
import {
  datasetOf,
  isTimed,
  linkedBy,
  noEvents,
  plural,
  rowWords,
  snapshotLine,
  sourceLabel,
} from '../core/dataset';
import { terminalRanking } from './terminal-ranking';
import { eventsChart } from './events-chart';
import {
  activeTab,
  categoryParam,
  clampRange,
  collectWorkflowIds,
  Crumb,
  crumbs,
  DAILY_FROM,
  DAY,
  dateParam,
  exploreView,
  isoParam,
  latestWindow,
  dataSpan,
  listTerminals,
  panRange,
  parseCategory,
  parseWorkflows,
  PRESETS,
  previousPeriodText,
  resolveRange,
  toggleWorkflow,
  widthLabel,
  splitChart,
  zoomInRange,
  zoomOutRange,
} from './view';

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
    DatasetCards,
    DatasetTrendPanel,
    ComparePanel,
    RulesPanel,
    TerminalsPanel,
    TrendPanel,
    MatrixPanel,
    RowsTable,
    RowDrawer,
    TogetherPanel,
    LiveScope,
    CategoryPanel,
    MeasuresPanel,
    QueryWorkbench,
    ViewsRow,
    RouterLink,
    ScopeBar,
    LensBar,
    LinesPanel,
    Pin,
    UploadDialog,
  ],
  template: `
    <div class="head">
      <h1>Explore</h1>
      <p class="muted sub">
        {{
          everyRow()
            ? 'Every ' + words().one + ', with or without a time'
            : spanned()
              ? 'Every day of the export: ' + rangeText()
              : rangeText()
        }}
        @if (snapshotText(); as s) {
          <span class="faint"> · {{ s }}</span>
        }
        @if (followsNow() && !everyRow() && !spanned()) {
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
      @if (canUpload()) {
        <button
          type="button"
          class="btn small head-upload"
          (click)="uploadDlg.open(singleWorkflow())"
        >
          Upload data
        </button>
      }
    </div>
    <app-upload-dialog
      #uploadDlg
      [workflows]="workflows.value() ?? []"
      [initialWorkflow]="singleWorkflow()"
      [status]="uploadStatus.value() ?? null"
      (completed)="data.invalidate()"
    />

    <app-scope-bar
      [trail]="trail()"
      [chips]="activeChips()"
      [canReset]="filtered()"
      (crumb)="goCrumb($event)"
      (removeChip)="navigate($event.removeParams)"
      (reset)="reset()"
    />

    @if (!records()) {
      @if (!events() || analyzing()) {
        <div class="views" role="tablist" aria-label="What to explore">
          <button
            role="tab"
            [class.on]="events() && !analyzing()"
            [attr.aria-selected]="events() && !analyzing()"
            (click)="setView('events')"
          >
            <span class="view-name">Events</span>
            <span class="view-sub">How often it happened</span>
          </button>
          <button
            role="tab"
            [class.on]="!events() && !analyzing()"
            [class.dim]="hasRules() === false"
            [attr.aria-selected]="!events() && !analyzing()"
            [title]="hasRules() === false ? noRulesText() : ''"
            (click)="setView('flows')"
          >
            <span class="view-name">Flows</span>
            <span class="view-sub">Did it work, and how fast</span>
          </button>
          @if (analyzing()) {
            <button role="tab" class="on" aria-selected="true">
              <span class="view-name">Slice</span>
            </button>
          }
        </div>
      }
    } @else if (analyzing()) {
      <div class="views" role="tablist" aria-label="What to explore">
        <button role="tab" [attr.aria-selected]="false" (click)="setView('events')">
          <span class="view-name">{{ capital(words().many) }}</span>
        </button>
        <button role="tab" class="on" aria-selected="true">
          <span class="view-name">Slice</span>
        </button>
      </div>
    }

    @if (!records() && !analyzing() && older(); as o) {
      <div class="older fade-in" role="status">
        <span>
          No {{ words().many }} in {{ o.where }}. The newest data is from <b>{{ o.newest }}</b>.
        </span>
        <button class="btn small" (click)="goTo(o.from, o.to)">Show {{ o.span }}</button>
      </div>
    }

    @if (analyzing()) {
      @if (analyzeWorkflow(); as awf) {
        <app-query-workbench
          [workflow]="awf"
          [workflows]="selectedWorkflows()"
          [allWorkflows]="workflows.value() ?? []"
          [untimed]="everyRow()"
          [fromIso]="isoParam(range().from)"
          [toIso]="isoParam(range().to)"
          [terminal]="t()"
          [sourceLabel]="sourceName()"
          [initialMetric]="m_()"
          [initialDim]="dim()"
          [initialDim2]="dim2()"
          [initialAgg]="agg()"
          [initialFilters]="flt()"
          (stateChange)="navigate($event)"
        />
      } @else {
        <section class="panel empty-state fade-in">
          <h2>Select a workflow to analyze</h2>
          <p class="muted">Choose a workflow above to query and group its dimensions.</p>
        </section>
      }
    } @else if (records()) {
      @if (measured(); as m) {
        @if (m.dataset.shape === 'measurements') {
          <app-dataset-trend-panel
            [workflow]="m.workflow"
            [dataset]="m.dataset"
            [from]="everyRow() ? undefined : fromDate()"
            [to]="everyRow() ? undefined : dayAfterRange()"
            [rowLabel]="words().many"
            [initialMeasure]="m_()"
            (measureChange)="navigate({ m: $event })"
          />
        }
      }
      @if (viewed(); as w) {
        <app-views-row
          [workflow]="w.workflow"
          [views]="w.views"
          [range]="everyRow() ? null : range()"
        />
      }
      @if (measured() && lenses().length && shownTab() !== 'rows') {
        <app-lens-bar
          [options]="lenses()"
          [active]="lens()"
          [sourceName]="plural(sourceName())"
          [rowsLabel]="capital(words().many)"
          [canSlice]="!!analyzeWorkflow()"
          [thenByOptions]="thenByOptions()"
          [thenBy]="activeThenBy()"
          (pick)="setLens($event)"
          (thenByChange)="setThenBy($event)"
          (rows)="setTab('rows')"
          (slice)="sliceFromLens()"
        />
        @if (activeThenBy(); as d2) {
          @if (singleWorkflow(); as wf) {
            <app-matrix-panel
              [workflow]="wf"
              [workflows]="selectedWorkflows()"
              [untimed]="everyRow()"
              [fromIso]="isoParam(range().from)"
              [toIso]="isoParam(range().to)"
              [rangeSeconds]="range().to - range().from"
              [terminal]="t()"
              [filtersCount]="activeFilterCount()"
              [dim1]="activePrimaryField()!"
              [dim2]="d2"
              [rowLabel]="fieldLabelFor(activePrimaryField()!)"
              [colLabel]="fieldLabelFor(d2)"
              [metricField]="activeDatasetMeasure()"
              (clear)="setThenBy('')"
              (narrowTo7d)="setPreset('7d')"
            />
          }
        } @else if (measured(); as m) {
          <app-measures-panel
            [kind]="m.dataset.shape === 'measurements' ? 'measures' : 'breakdown'"
            [showBy]="false"
            [workflow]="m.workflow"
            [dataset]="m.dataset"
            [from]="everyRow() ? undefined : fromDate()"
            [to]="everyRow() ? undefined : dayAfterRange()"
            [sourceLabel]="sourceName()"
            [rowLabel]="words().many"
            [initialMeasure]="m_()"
            [initialDimension]="activeDatasetDim()"
            [initialValue]="val()"
            (drill)="drillDimension($event)"
          />
        }
        @if (compareField(); as f) {
          <app-compare-panel [field]="f" [workflows]="workflows.value() ?? []" />
        }
      } @else {
        @if (measured() && lenses().length) {
          <h2 class="level">{{ capital(words().many) }}</h2>
        } @else if (measured(); as m) {
          <app-measures-panel
            [kind]="m.dataset.shape === 'measurements' ? 'measures' : 'breakdown'"
            [workflow]="m.workflow"
            [dataset]="m.dataset"
            [from]="everyRow() ? undefined : fromDate()"
            [to]="everyRow() ? undefined : dayAfterRange()"
            [sourceLabel]="sourceName()"
            [rowLabel]="words().many"
            [initialMeasure]="m_()"
            [initialDimension]="dim()"
            [initialValue]="val()"
            (drill)="drillDimension($event)"
          />
        }
        <app-lines-panel
          [workflows]="selectedWorkflows()"
          [terminal]="t()"
          [untimed]="everyRow()"
          [words]="words()"
          [sourceLabel]="sourceName()"
          [rowsLabel]="words().many"
          [from]="range().from"
          [to]="range().to"
          [text]="q() ?? ''"
          [selected]="row()"
          [attrs]="rowAttrs()"
          (search)="onSearch($event)"
          (open)="openRow($event)"
        >
          @if (subject(); as s) {
            <a
              class="btn small"
              routerLink="/subject"
              [queryParams]="filters.link({ field: s.field })"
              >Find a {{ s.label.toLowerCase() }}</a
            >
          }
        </app-lines-panel>
      }
    } @else if (events()) {
      <div class="explain-row">
        <p class="lead">
          @if (total() === 0) {
            No {{ words().many }} in this range.
          } @else if (heatMode()) {
            @if (heatLoading()) {
              <span class="faint">Reading the workflows…</span>
            } @else if (!heat().length) {
              <span class="faint">No workflow here holds events over time.</span>
            } @else if (unusualCount() === 1) {
              <b class="data">{{ heat()[0].label }}</b> had times far above its usual; the rest look
              as usual.
            } @else if (unusualCount()) {
              <b>{{ unusualCount() }}</b> of {{ heat().length }} workflows had times far above their
              usual.
            } @else {
              All {{ heat().length }} workflows look as usual.
            }
          } @else if (total() === null) {
            <span class="faint">Reading the events…</span>
          } @else {
            <b class="data">{{ fmt(total()) }}</b>
            {{ total() === 1 ? words().one : words().many }}{{ sourceText() }}
            @if (change(); as c) {
              ,
              <span
                class="change"
                [class.up]="c.tone === 'up'"
                [class.down]="c.tone === 'down'"
                [title]="c.title.replace('usually', previousText() + ':')"
                >{{ c.label }}</span>&nbsp;{{ previousText() }}
            }
            .
          }
        </p>
        <app-pin [options]="pins()" />
      </div>

      <app-trend-panel
        [title]="
          heatMode()
            ? capital(words().many) + ' by workflow'
            : capital(words().many) + ' over time'
        "
        [heatMode]="heatMode()"
        [heat]="heat()"
        [heatLoading]="heatLoading()"
        [heatChanges]="heatChanges()"
        [daily]="daily()"
        [multiples]="multiples()"
        [chart]="chart()"
        [usual]="usual()"
        [error]="error()"
        [logScale]="logScale()"
        [stacked]="stacked()"
        [splittable]="splittable()"
        [canZoomIn]="canZoomIn()"
        [canZoomOut]="canZoomOut()"
        [followsNow]="followsNow()"
        [legendWorkflows]="legendWorkflows()"
        [selectedWorkflows]="selectedWorkflows()"
        [hasOtherSeries]="hasOtherSeries()"
        [workflowVar]="workflowVarFn"
        [previousText]="previousText()"
        [caption]="eventsText()"
        [hasRules]="hasRules() === true"
        (zoomIn)="zoomIn()"
        (zoomOut)="zoomOut()"
        (pan)="pan($event)"
        (scaleChange)="setScale($event)"
        (layoutChange)="setLayout($event)"
        (pickWf)="pickWf($event)"
        (toggleWf)="toggleWf($event)"
        (drill)="drill($event)"
        (drillInto)="drillInto($event.workflow, $event.range)"
        (zoom)="zoom($event)"
        (metricChange)="setMetric($event)"
      />

      @if (selectedWorkflows().length === 2 && chart(); as c) {
        <app-together-panel
          [a]="selectedWorkflows()[0]"
          [b]="selectedWorkflows()[1]"
          [colorA]="workflowVar(selectedWorkflows()[0])"
          [colorB]="workflowVar(selectedWorkflows()[1])"
          [chart]="c"
          [range]="range()"
          [daily]="daily()"
          [terminal]="t()"
          (pick)="openSourceDay($event)"
        />
      } @else if (selectedWorkflows().length > 2) {
        <p class="pick-hint faint">Pick two workflows to see how they relate.</p>
      }

      @if (heatMode()) {
        <p class="pick-hint faint">
          Pick a workflow to see its {{ plural(sourceName()).toLowerCase() }}, categories and
          {{ words().many }}.
        </p>
      } @else {
        @if (shownTab() === 'rows') {
          <h2 class="level">{{ capital(words().many) }}</h2>
        } @else {
          <app-lens-bar
            [options]="lenses()"
            [active]="lens()"
            [sourceName]="plural(sourceName())"
            [rowsLabel]="capital(words().many)"
            [canSlice]="!!analyzeWorkflow()"
            [thenByOptions]="thenByOptions()"
            [thenBy]="activeThenBy()"
            (pick)="setLens($event)"
            (thenByChange)="setThenBy($event)"
            (rows)="setTab('rows')"
            (slice)="sliceFromLens()"
          />
        }

        @if (activeThenBy(); as d2) {
          @if (singleWorkflow(); as wf) {
            <app-matrix-panel
              [workflow]="wf"
              [workflows]="selectedWorkflows()"
              [untimed]="false"
              [fromIso]="isoParam(range().from)"
              [toIso]="isoParam(range().to)"
              [rangeSeconds]="range().to - range().from"
              [terminal]="t()"
              [filtersCount]="activeFilterCount()"
              [dim1]="activePrimaryField()!"
              [dim2]="d2"
              [rowLabel]="fieldLabelFor(activePrimaryField()!)"
              [colLabel]="fieldLabelFor(d2)"
              (clear)="setThenBy('')"
              (narrowTo7d)="setPreset('7d')"
            />
          }
        } @else if (shownTab() === 'terminals') {
          <app-terminals-panel
            [list]="terminalList()"
            [total]="ranked().length"
            [loading]="terminalsLoading()"
            [hasOther]="hasOtherTerminals()"
            [picked]="t()"
            [sourceLabel]="sourceName()"
            [rowLabel]="words().many"
            [previousText]="previousText()"
            [(query)]="terminalQuery"
            [(all)]="allTerminals"
            (pick)="setTerminal($event)"
          />
        }

        @if (shownTab() === 'categories' && hasCategories() === false) {
          <section class="panel empty-state fade-in">
            <h2>No categories here</h2>
            <p class="muted">
              Categories rank the values of a field, such as error codes or levels. A workflow
              counts them only when its config has a <span class="mono">categories</span> block, and
              {{ singleWorkflow() ?? 'the shown workflows' }} counted none in this range.
            </p>
            <a class="btn small" [routerLink]="configLink()">Open the workflow config</a>
          </section>
        }

        <div [hidden]="shownTab() !== 'rows'">
          @if (shownTab() === 'rows') {
            <app-lines-panel
              [workflows]="selectedWorkflows()"
              [terminal]="t()"
              [sourceLabel]="sourceName()"
              [rowsLabel]="words().many"
              [from]="range().from"
              [to]="range().to"
              [text]="q() ?? ''"
              [selected]="row()"
              [attrs]="rowAttrs()"
              (search)="onSearch($event)"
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

    @if (events() && !records() && heatMode() && datasetCards().length) {
      <app-dataset-cards [items]="datasetCards()" (pick)="pickWf($event)" />
    }
    @if (events() && !records() && !heatMode() && viewed(); as w) {
      <app-views-row [workflow]="w.workflow" [views]="w.views" [range]="range()" />
    }
    @if (events() && !records() && !heatMode() && measured(); as m) {
      @if (m.dataset.shape === 'measurements') {
        <app-measures-panel
          [workflow]="m.workflow"
          [dataset]="m.dataset"
          [from]="fromDate()"
          [to]="dayAfterRange()"
          [sourceLabel]="sourceName()"
          [initialMeasure]="m_()"
          [initialDimension]="dim()"
          [initialValue]="val()"
        />
      } @else if (
        m.dataset.shape === 'events' &&
        hasDimensions(m.dataset) &&
        shownTab() === 'dimension' &&
        !activeThenBy()
      ) {
        <app-measures-panel
          kind="breakdown"
          [showBy]="false"
          (drill)="drillDimension($event)"
          [workflow]="m.workflow"
          [dataset]="m.dataset"
          [from]="fromDate()"
          [to]="dayAfterRange()"
          [sourceLabel]="sourceName()"
          [initialDimension]="dim()"
        />
      }
    }

    @if (events() && !records() && !heatMode() && compareField(); as f) {
      <app-compare-panel [field]="f" [workflows]="workflows.value() ?? []" />
    }

    <app-category-panel
      [workflows]="selectedWorkflows()"
      [range]="range()"
      [daily]="daily()"
      [category]="category()"
      [terminalFiltered]="!!t()"
      [scale]="logScale() ? 'log' : 'linear'"
      [shown]="events() && !records() && !heatMode() && shownTab() === 'categories'"
      (available)="hasCategories.set($event)"
      (pick)="setCategory($event?.name, $event?.value)"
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
      [sourceLabel]="sourceName()"
      [scale]="logScale() ? 'log' : 'linear'"
      [shown]="
        (!events() && !records() && !analyzing()) ||
        (events() && !records() && !heatMode() && shownTab() === 'rule')
      "
      [measure]="measure() === 'duration' ? 'duration' : 'outcomes'"
      [previousText]="previousText()"
      [flowsOpen]="shownTab() === 'rows'"
      (measureChange)="navigate({ measure: $event === 'duration' ? 'duration' : null })"
      (showEvents)="setView('events')"
      (available)="hasRules.set($event)"
      (opened)="openedRule.set($event)"
      (pick)="setRule($event)"
      (drill)="drill($event)"
      (zoom)="zoom($event)"
    >
      <app-pin [options]="pins()" />
    </app-rules-panel>

    @if (!events() && !records() && !analyzing() && shownTab() === 'rows' && tableRule(); as r) {
      <div #flows class="flows">
        <app-rows-table
          [workflow]="r.workflow"
          [rule]="r.name"
          [terminal]="t()"
          [sourceLabel]="sourceName()"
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
        [sourceLabel]="sourceName()"
        (closed)="openRow(undefined)"
        (showTerminal)="setTerminal($event)"
        (openRow)="openRow($event)"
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
    .head-upload {
      margin-left: auto;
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
    /* Events | Flows | Analyze: one slim tab strip. */
    .views {
      display: flex;
      gap: 4px;
      margin: 0 0 14px;
      border-bottom: 1px solid var(--line);
    }
    .views button {
      padding: 8px 14px;
      margin-bottom: -1px;
      border: 0;
      border-bottom: 2px solid transparent;
      background: none;
      color: var(--fg-2);
      font: inherit;
      font-size: 14px;
      cursor: pointer;
      transition:
        border-color var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }
    .views button:hover {
      color: var(--fg);
    }
    .views button.on {
      color: var(--fg);
      font-weight: 600;
      border-bottom-color: var(--fg);
    }
    .view-sub {
      display: none;
    }
    .views button.dim {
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
  /** Dataset measure, dimension, and picked value from a dashboard tile or Overview link. */
  readonly m_ = input<string>(undefined, { alias: 'm' });
  readonly dim = input<string>();
  readonly dim2 = input<string>();
  readonly agg = input<string>();
  readonly flt = input<string>();
  readonly val = input<string>();
  /** The top bar's conditions (filters/global-filter.ts). */
  readonly where = input<string>();

  /** `flows` for the Flows view; `analyze` for the multi-dimensional workbench; Events otherwise. */
  readonly view = input<string>();
  protected readonly activeView = computed(() => exploreView(this.view(), this.tab(), this.rule()));
  protected readonly events = computed(() => this.activeView() === 'events');
  protected readonly analyzing = computed(() => this.activeView() === 'analyze');
  protected readonly isoParam = isoParam;
  protected readonly analyzeWorkflow = computed(
    () => this.selectedWorkflows()[0] ?? this.allWorkflowIds()[0] ?? '',
  );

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
  /** Removable scope chips built from the URL via drill/drill-state.ts. */
  protected readonly activeChips = computed(() =>
    scopeChips({
      workflows: this.selectedWorkflows(),
      source: this.t(),
      category: this.category(),
      rule: this.rulePick(),
      outcome: this.outcomePick(),
      where: decodeWhere(this.where()),
      zoomedText: this.zoomed() && !this.everyRow() ? this.rangeText() : null,
      preset: this.preset(),
      search: this.q(),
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

  /**
   * When the shown range has no events at all (old logs), where the newest data is: the same length of time, up to
   * the newest day with data. Explore never moves there on its own; the notice offers it.
   */
  private readonly olderWindow = resource({
    params: () => {
      const c = this.events$.freshChart();
      if (!c || this.total() !== 0) return undefined;
      return {
        wf: this.wf() ?? '',
        from: this.range().from,
        to: this.range().to,
        v: this.data.version(),
      };
    },
    loader: async ({ params }) => {
      const wfs = parseWorkflows(params.wf);
      const rows =
        wfs.length <= 1
          ? await this.data.totals({ Workflow: wfs[0], By: 'day' })
          : (await this.data.totals({ By: 'workflow,day' })).filter((r) =>
              wfs.includes(r.workflow ?? ''),
            );
      const win = latestWindow(rows, params.to - params.from);
      return win && win.to <= params.from ? win : null;
    },
  });
  protected readonly older = computed(() => {
    const w = this.olderWindow.value();
    if (!w || !this.events$.freshChart() || this.total() !== 0) return null;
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
    const attrs = { ...(c?.value ? { [c.name]: c.value } : {}), ...this.barAttrs() };
    return Object.keys(attrs).length ? attrs : undefined;
  });
  /**
   * The top bar's conditions with one value, as the lines' attribute filter. The lines endpoint matches one exact
   * value for every workflow in view, so a condition is sent only when every workflow in view has its field; a
   * condition with several values or a range narrows subjects and comparisons instead (filters/cohort.ts).
   */
  private readonly barAttrs = computed(() => {
    const view = inView(this.workflows.value() ?? [], {
      workflows: this.selectedWorkflows(),
      where: [],
    });
    const out: Record<string, string> = {};
    for (const c of decodeWhere(this.where())) {
      if (view.length && view.every((w) => c.field in datasetOf(w).fields)) {
        Object.assign(out, exactAttrs([c]));
      }
    }
    return out;
  });

  private readonly data = inject(DataService);
  private readonly clock = inject(DataClock);
  private readonly router = inject(Router);
  protected readonly filters = inject(FilterState);
  protected readonly color = seriesVar;

  /** Now, fixed per navigation, so a view doesn't shift while it loads. */
  private readonly now = signal(Math.floor(Date.now() / 1000));

  protected readonly live = inject(LiveService);
  private readonly me = inject(Me);
  protected readonly uploadStatus = resource({ loader: () => this.data.portalUploadStatus() });
  protected readonly canUpload = computed(
    () =>
      this.me.canChangeWorkflows() &&
      !!this.uploadStatus.value()?.available &&
      (this.workflows.value()?.length ?? 0) > 0,
  );
  readonly liveParam = input<string>(undefined, { alias: 'live' });
  /** The view reaches the present, so new data can appear in it. */
  protected readonly followsNow = computed(() => this.range().to >= this.now() - 120);
  protected readonly isLive = computed(() => this.followsNow() && this.liveParam() !== 'off');
  protected readonly updatedAt = signal<string | null>(null);

  protected readonly preset = computed(() => this.range_() ?? '30d');
  protected readonly zoomed = computed(() => !!this.from() && !!this.to());
  /**
   * Every picked workflow is an exported (snapshot) events workflow and no range is picked: the days its data
   * covers. An export holds whatever dates it holds, so "the last 30 days" would hide most of it.
   */
  private readonly snapshotSpan = resource({
    params: () => {
      if (this.from() || this.to() || this.range_()) return undefined;
      const sel = this.selectedWorkflows();
      const ds = this.datasets();
      if (
        !sel.length ||
        !ds.length ||
        !ds.every((d) => d.shape === 'events' && d.mode === 'snapshot')
      )
        return undefined;
      return { wf: sel, v: this.data.version() };
    },
    loader: async ({ params }) => dataSpan(await this.data.totalsOf({ By: 'day' }, params.wf)),
  });
  /** The range is the snapshot's days (snapshotSpan), not a preset. */
  protected readonly spanned = computed(() => !!this.snapshotSpan.value());
  protected readonly range = computed(
    () =>
      this.snapshotSpan.value() ??
      // Presets end at the newest data: the real time while data comes in, else where the data ends.
      resolveRange(this.from(), this.to(), this.preset(), this.clock.at(this.now())),
  );
  protected readonly daily = computed(() => this.range().to - this.range().from >= DAILY_FROM);
  protected readonly rangeText = computed(() => formatRange(this.range().from, this.range().to));
  protected readonly fromDate = computed(() => dateParam(this.range().from));

  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  protected readonly allWorkflowIds = computed(() =>
    (this.workflows.value() ?? []).map((w) => w.id).sort((a, b) => a.localeCompare(b)),
  );
  protected readonly selectedWorkflows = computed(() => parseWorkflows(this.wf()));
  /** The datasets of the picked workflows, or of all of them when none is picked. */
  private readonly datasets = computed(() => {
    const all = this.workflows.value() ?? [];
    const sel = new Set(this.selectedWorkflows());
    return all.filter((w) => !sel.size || sel.has(w.id)).map((w) => datasetOf(w));
  });
  /**
   * No picked workflow holds events (records, measurements): counting rows per day means nothing, so Explore shows
   * the workflow's views, its measures and its rows instead of "Events over time".
   */
  protected readonly records = computed(
    () => this.selectedWorkflows().length > 0 && noEvents(this.datasets()),
  );
  /** Those rows are read whole, with no range: records, or exported (snapshot) data. */
  protected readonly everyRow = computed(
    () =>
      this.records() &&
      this.datasets().every((d) => d.shape === 'records' || d.mode === 'snapshot'),
  );
  /** The one picked workflow's subject (`dataset.subject`), for "Find a student". */
  protected readonly subject = computed(() => {
    const id = this.singleWorkflow();
    const w = id ? (this.workflows.value() ?? []).find((x) => x.id === id) : undefined;
    return w ? datasetOf(w).subject : undefined;
  });
  /** What the picked workflows call a row: "grade" and "grades", else "event" and "events". */
  protected readonly words = computed(() => rowWords(this.datasets()));
  /** What the picked workflows call a source, e.g. "School"; "Source" by default. */
  protected readonly sourceName = computed(() => sourceLabel(this.datasets()));
  protected readonly plural = plural;
  protected capital(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  protected readonly hasDimensions = hasDimensions;

  /**
   * What the breakdown under the chart can be: the source, a category, or a dataset dimension. One selector for all of
   * them (drill/lens.ts); dimensions need one workflow, since a field belongs to a dataset.
   */
  protected readonly lenses = computed<LensOption[]>(() => {
    if (this.heatMode()) return [];
    if (this.records()) {
      if (!this.singleWorkflow()) return [];
      return lensOptions({
        datasets: this.datasets(),
        hasRules: false,
        hasCategories: false,
        hasEvents: false,
      });
    }
    const all = lensOptions({
      datasets: this.datasets(),
      hasRules: this.hasRules() === true,
      hasCategories: this.hasCategories() !== false || this.shownTab() === 'categories',
      hasEvents: true,
    });
    // Outcomes are a breakdown of one rule, so they live in the rule's view, not here.
    const some = all.filter((o) => o.kind !== 'outcome');
    return this.singleWorkflow() ? some : some.filter((o) => o.kind !== 'dimension');
  });
  /** The active dimension field when a dataset workflow is broken down by its lens bar. */
  protected readonly activeDatasetDim = computed(() => {
    const dims = this.lenses().filter((o) => o.kind === 'dimension');
    const named = this.dim();
    return dims.find((o) => o.field === named)?.field ?? dims[0]?.field;
  });
  /** The lens on screen: the open tab, and for a dimension the one `dim` names (else the first). */
  protected readonly lens = computed(() => {
    if (this.records()) {
      const f = this.activeDatasetDim();
      return f ? dimensionLensId(f) : '';
    }
    const tab = this.shownTab();
    if (tab === 'categories') return 'category';
    if (tab === 'rule') return 'rule';
    if (tab !== 'dimension') return 'source';
    const dims = this.lenses().filter((o) => o.kind === 'dimension');
    const named = this.dim() ? dimensionLensId(this.dim()!) : undefined;
    return dims.find((o) => o.id === named)?.id ?? dims[0]?.id ?? 'source';
  });

  /** The queryable field of the currently active lens, for the inline "then by" 2D matrix. */
  protected readonly activePrimaryField = computed<string | undefined>(() => {
    if (!this.singleWorkflow()) return undefined;
    if (this.records()) return this.activeDatasetDim();
    const tab = this.shownTab();
    if (tab === 'terminals') return '@source';
    if (tab === 'dimension') {
      const dims = this.lenses().filter((o) => o.kind === 'dimension');
      return dims.find((o) => o.field === this.dim())?.field ?? dims[0]?.field;
    }
    return undefined;
  });

  /** Choices for the inline "then by" matrix dropdown: other queryable fields besides the active lens. */
  protected readonly thenByOptions = computed<ThenByOption[]>(() => {
    const primary = this.activePrimaryField();
    if (!primary || !this.singleWorkflow()) return [];
    const out: ThenByOption[] = [];
    if (!this.records() && primary !== '@source') {
      out.push({ value: '@source', label: this.sourceName() });
    }
    for (const o of this.lenses()) {
      if (o.kind === 'dimension' && o.field && o.field !== primary) {
        out.push({ value: o.field, label: o.label });
      }
    }
    return out;
  });

  protected readonly activeThenBy = computed(() => {
    const d2 = this.dim2();
    return d2 && this.thenByOptions().some((o) => o.value === d2) ? d2 : '';
  });

  protected readonly activeFilterCount = computed(() => decodeWhere(this.where()).length);

  protected readonly activeDatasetMeasure = computed(() => {
    const m = this.measured();
    if (!m || m.dataset.shape !== 'measurements') return undefined;
    const ms = measureOptions(m.dataset);
    const init = this.m_();
    if (init && ms.some((o) => o.value === init)) return init;
    return ms[0]?.value;
  });

  protected fieldLabelFor(field: string): string {
    if (field === '@source') return this.sourceName();
    return this.lenses().find((o) => o.field === field)?.label ?? field;
  }

  protected setThenBy(field: string): void {
    this.navigate({ dim2: field || null });
  }

  /** A value of a dimension was clicked: narrow to it (a top-bar condition) and open its records. */
  protected drillDimension(d: { dimension: string; value: string }): void {
    if (d.dimension === '@source') {
      this.setTerminal(d.value);
      return;
    }
    const where = decodeWhere(this.where()).filter((c) => c.field !== d.dimension);
    where.push({ field: d.dimension, values: [d.value] });
    this.navigate({ where: encodeWhere(where), tab: 'rows', dim: null, val: null, row: null });
  }

  /** Two fields at once: opens the slicer on the breakdown that is on screen, so nothing is picked twice. */
  protected sliceFromLens(): void {
    const dim = this.records()
      ? (this.activeDatasetDim() ?? null)
      : this.shownTab() === 'dimension'
        ? this.dim() || null
        : this.shownTab() === 'terminals'
          ? '@source'
          : null;
    this.navigate({ view: 'analyze', row: null, tab: null, dim, dim2: null });
  }

  protected setLens(o: LensOption): void {
    if (this.records()) {
      this.navigate({ tab: null, dim: o.field ?? null, dim2: null, val: null });
      return;
    }
    if (o.kind === 'category') this.navigate({ tab: 'categories', dim: null, dim2: null });
    else if (o.kind === 'rule') this.navigate({ tab: 'rule', dim: null, dim2: null });
    else if (o.kind === 'dimension')
      this.navigate({ tab: 'dimension', dim: o.field ?? null, dim2: null });
    else this.navigate({ tab: null, dim: null, dim2: null });
  }
  /** One picked snapshot workflow: when its data was last replaced, and its rows. */
  protected readonly snapshotText = computed(() => {
    const id = this.singleWorkflow();
    return id ? snapshotLine((this.workflows.value() ?? []).find((w) => w.id === id)) : null;
  });
  /** One picked workflow whose dataset has measures or dimensions: the Measures or Breakdown panel shows it. */
  protected readonly measured = computed(() => {
    const id = this.singleWorkflow();
    const w = id ? (this.workflows.value() ?? []).find((x) => x.id === id) : undefined;
    const dataset = w ? datasetOf(w) : undefined;
    return id && dataset && hasMeasures(dataset) ? { workflow: id, dataset } : null;
  });
  /** The one picked workflow's views (dataset.views), when it has any. */
  protected readonly viewed = computed(() => {
    const id = this.singleWorkflow();
    const w = id ? (this.workflows.value() ?? []).find((x) => x.id === id) : undefined;
    const views = w ? datasetOf(w).views : [];
    return id && views.length ? { workflow: id, views } : null;
  });
  /** The UTC day after the range's last day, for the measures' day range. */
  protected readonly dayAfterRange = computed(() =>
    dateParam(Math.max(this.range().from, this.range().to - 1) + 86_400),
  );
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
      !this.daily() && this.events$.histogram.hasValue()
        ? this.events$.histogram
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
  protected readonly workflowVarFn = (id: string) => this.workflowVar(id);

  protected isWorkflowActive(id: string): boolean {
    const sel = this.selectedWorkflows();
    return sel.length === 0 || sel.includes(id);
  }

  protected readonly legendWorkflows = computed(() => this.knownWorkflowIds());

  protected readonly hasOtherSeries = computed(
    () => this.chart()?.series.some((s) => s.other) ?? false,
  );

  /**
   * Explore with all workflows (and more than one): a heatmap, one row per workflow against its own usual, instead
   * of one chart each and a sum that has no meaning.
   */
  protected readonly heatMode = computed(
    () => this.selectedWorkflows().length === 0 && this.allWorkflowIds().length > 1,
  );
  private readonly events$ = eventsChart(this.data, {
    daily: this.daily,
    range: this.range,
    t: this.t,
    selectedWorkflows: this.selectedWorkflows,
    shownWorkflows: this.shownWorkflows,
    heatMode: this.heatMode,
    workflowToken: (id) => this.workflowToken(id),
  });
  protected readonly chart = this.events$.chart;
  protected readonly error = this.events$.error;
  /** The workflows with no usual day (records, measurements, snapshots): never "far above their usual". */
  private readonly untimedIds = computed(
    () =>
      new Set(
        (this.workflows.value() ?? []).filter((w) => !isTimed(datasetOf(w))).map((w) => w.id),
      ),
  );
  /** The workflows with no events at all (records, measurements): the heatmap has nothing to draw for them. */
  private readonly noEventIds = computed(
    () =>
      new Set(
        (this.workflows.value() ?? [])
          .filter((w) => datasetOf(w).shape !== 'events')
          .map((w) => w.id),
      ),
  );
  protected readonly heat = computed(() => {
    const untimed = this.untimedIds();
    const none = this.noEventIds();
    return this.events$
      .heat()
      .filter((r) => !none.has(r.label))
      .map((r) => (untimed.has(r.label) ? { ...r, score: 0 } : r))
      .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
  });
  /** True until the heatmap's numbers have arrived. */
  protected readonly heatLoading = computed(() => this.events$.heat().length === 0);
  /** With every workflow on show: the records and measurements, as cards under the heatmap. */
  protected readonly datasetCards = computed(() =>
    this.heatMode()
      ? (this.workflows.value() ?? [])
          .filter((w) => datasetOf(w).shape !== 'events')
          .map((w) =>
            datasetHeadline(
              {
                id: w.id,
                description: w.description ?? null,
                dataset: datasetOf(w),
                snapshot: w.snapshot,
              },
              null,
            ),
          )
          .sort((a, b) => a.id.localeCompare(b.id))
      : [],
  );
  /** The one picked workflow's subject field, when other workflows share it: Compare is offered then. */
  protected readonly compareField = computed(() => {
    const f = this.subject()?.field;
    return f && linkedBy(this.workflows.value() ?? [], f).length > 1 ? f : null;
  });
  protected readonly usual = this.events$.usual;
  protected readonly total = this.events$.total;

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

  /** Heatmap rows with at least one cell far above their usual. */
  protected readonly unusualCount = computed(() => this.heat().filter((r) => r.score > 0).length);
  /** " from 12 sources" for the lead sentence; empty while loading or with one source picked. */
  protected readonly sourceText = computed(() => {
    const n = this.terminalsWithMatches();
    if (!n || this.t()) return '';
    const one = this.sourceName().toLowerCase();
    return ` from ${n} ${n === '1' ? one : plural(one)}`;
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
        const rows = await this.data.totals({ ...base, By: 'workflow' });
        return byWorkflow(
          params.wfs.map((wf) => [
            wf,
            rows.filter((r) => r.workflow === wf).reduce((sum, r) => sum + Number(r.matched), 0),
          ]),
        );
      }
      if (!params.wfs.length) {
        // All workflows: one bucket, split by workflow like the chart (the rest is "Other", keyed '').
        const h = await this.data.histogram({ ...base, Buckets: 1, By: 'workflow', MaxSeries: 8 });
        return byWorkflow(h.series.map((s) => [s.key ?? '', s.total]));
      }
      const hs = await this.data.workflowHistograms({ ...base, Buckets: 1 }, params.wfs);
      return byWorkflow(hs.map((h) => [h.label, h.histogram.total]));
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
  protected readonly previousTotal = computed(() => this.previousKept()?.total ?? null);
  /** "1.2×" the period before, grey unless far off; null while loading or when there was nothing before. */
  protected readonly change = computed(() => {
    const now = this.total();
    const before = this.previousTotal();
    return now === null || before === null ? null : compareToUsual(now, before);
  });
  protected readonly previousText = computed(() => previousPeriodText(this.range()));

  /** What one bar of the Events chart is, in plain words. */
  protected readonly eventsText = computed(() => {
    const one = this.singleWorkflow();
    const bucket = this.bucketLabel();
    const per = bucket === '…' ? '' : ` per ${bucket}`;
    const band = this.usual()
      ? this.daily()
        ? ' The grey band is the usual day: the middle half of the days shown, the dashed line their median.'
        : ' The grey band is the usual for that time of day: the middle half of the last 7 days, the dashed line their median.'
      : '';
    if (one) return `Each bar counts the records that matched ${one}${per}.${band}`;
    if (this.heatMode())
      return `One row per workflow, one cell${per}. Each cell is that workflow's events against ${this.daily() ? 'its own usual day' : 'the same time the day before'}, so a small workflow's spike shows as clearly as a big one's.`;
    return this.stacked()
      ? `Each bar counts the records each workflow matched${per}, one color per workflow, stacked.`
      : `One chart per workflow, each with its own scale. Each bar counts the records that workflow matched${per}.${this.daily() ? " The grey band is that workflow's usual day: the middle half of the days shown, the dashed line their median." : ''}`;
  });

  protected readonly noRulesText = computed(() => {
    const one = this.singleWorkflow();
    return (
      (one ? `${one} has no rules. ` : 'None of the shown workflows has rules. ') +
      'A rule follows a flow, such as one request, through its records and tells whether it ' +
      'completed and how long it took. Rules are set in the workflow config.'
    );
  });

  /** The workflow's config, or the list of workflows. */
  protected readonly configLink = computed(() => {
    const one = this.singleWorkflow();
    return one ? ['/settings/workflows', one] : ['/settings/workflows'];
  });

  private readonly sources = terminalRanking(this.data, {
    daily: this.daily,
    selectedWorkflows: this.selectedWorkflows,
    t: this.t,
    range: this.range,
    previousRange: this.previousRange,
    events: this.events,
    heatMode: this.heatMode,
  });
  protected readonly ranked = this.sources.ranked;
  protected readonly hasOtherTerminals = this.sources.hasOther;
  protected readonly terminalsLoading = this.sources.loading;
  protected readonly terminalsWithMatches = this.sources.withMatches;

  protected readonly terminalList = computed(() =>
    listTerminals(this.ranked(), this.terminalQuery(), this.allTerminals()),
  );
  protected readonly bucketLabel = computed(() => {
    if (this.daily()) return 'day';
    const h = this.events$.histogram;
    return h.hasValue() ? widthLabel(h.value().bucketSeconds) : '…';
  });

  protected fmt(n: number | null): string {
    return n === null ? '—' : numberFormat.format(n);
  }

  constructor() {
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
        this.view() ||
        this.m_() ||
        this.dim() ||
        this.dim2() ||
        this.agg() ||
        this.flt() ||
        this.val() ||
        this.where()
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
    this.terminalQuery.set('');
    this.allTerminals.set(false);
    this.now.set(Math.floor(Date.now() / 1000));
    void this.router.navigate([], { queryParams: {} });
  }

  protected setScale(s: 'linear' | 'log'): void {
    this.navigate({ scale: s === 'log' ? 'log' : null });
  }

  /** Toggles one workflow on or off in the graph without losing the current time range. */
  protected toggleWf(id: string): void {
    const next = toggleWorkflow(this.selectedWorkflows(), this.knownWorkflowIds(), id);
    this.navigate({ wf: next ? next.join(',') : null, row: null });
  }

  protected setTerminal(t: string | undefined): void {
    if (t === 'Other') return;
    // In Events, a picked terminal leads to its records; in Flows the table below follows it.
    this.navigate({ t: t ?? null, row: null, ...(t && this.events() ? { tab: 'rows' } : {}) });
  }

  /** Back up to a level of the breadcrumb. */
  protected goCrumb(c: Crumb): void {
    if (c.params) this.navigate(c.params);
  }

  protected setTab(id: string): void {
    this.navigate({ tab: id === 'terminals' ? null : id });
  }

  protected setMetric(m: 'events' | 'outcomes' | 'duration'): void {
    this.navigate(metricParams(m));
  }

  /**
   * Switches between Events and Flows. A picked rule belongs to Flows, so Events drops
   * it (Back brings it back); that also keeps an old `tab=rows&rule=…` link meaning Flows.
   */
  protected setView(v: 'events' | 'flows' | 'analyze'): void {
    // The open records (records or flows) belong to one view: switching closes them.
    if (v === 'events')
      this.navigate({ view: null, rule: null, outcome: null, row: null, tab: null });
    else if (v === 'flows') this.navigate({ view: 'flows', row: null, tab: null });
    else this.navigate({ view: 'analyze', row: null, tab: null });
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
    this.now.set(Math.floor(Date.now() / 1000));
    this.navigate({ range: id === '30d' ? null : id, from: null, to: null, row: null });
  }

  /** Shows a fixed range, e.g. the newest data from the "no events" notice. */
  protected goTo(from: number, to: number): void {
    this.navigate({ from: isoParam(from), to: isoParam(to), row: null });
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
    const next = clampRange(r, this.range());
    if (!next) return;
    this.navigate({
      ...(wf ? { wf } : {}),
      from: isoParam(next.from),
      to: isoParam(next.to),
      row: null,
    });
  }
  protected zoom(r: TimeRange): void {
    const next = clampRange(r, this.range());
    if (!next) return;
    this.navigate({ from: isoParam(next.from), to: isoParam(next.to), row: null });
  }

  /** Zooming in stops at a few minutes, the finest the chart shows in detail. */
  protected readonly canZoomIn = computed(() => this.range().to - this.range().from > 3 * 60);
  /** Zooming out stops at the widest preset. */
  protected readonly canZoomOut = computed(() => this.zoomed() || this.preset() !== '90d');

  /** Step in: the range a third as wide, around the same middle. */
  protected zoomIn(): void {
    this.zoom(zoomInRange(this.range()));
  }

  /** Slide the range half its width earlier (-1) or later (1), keeping its width. It stops at the newest data. */
  protected pan(dir: -1 | 1): void {
    const next = panRange(this.range(), dir, this.clock.at());
    this.navigate({ from: isoParam(next.from), to: isoParam(next.to), row: null });
  }

  /** Back up: the range three times as wide, around the same middle. */
  protected zoomOut(): void {
    const next = zoomOutRange(this.range(), this.clock.at());
    if (next === '90d') {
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

  /** A source-day both workflows were unusual on: that source, that day, its records. */
  protected openSourceDay(p: { terminal: string; day: string }): void {
    const from = Date.parse(p.day + 'T00:00:00Z') / 1000;
    this.navigate({
      t: p.terminal,
      from: isoParam(from),
      to: isoParam(from + DAY),
      tab: 'rows',
      row: null,
    });
  }

  protected openRow(id: string | undefined): void {
    this.navigate({ row: id ?? null });
  }

  protected navigate(queryParams: Record<string, string | null>): void {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge' });
  }
}

/** Events per workflow, and all of them together. */
function byWorkflow(entries: [string, number][]): { total: number; by: Map<string, number> } {
  return { total: entries.reduce((sum, [, n]) => sum + n, 0), by: new Map(entries) };
}
