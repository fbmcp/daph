// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, DestroyRef, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { AssistService, DashboardContext } from '../ai/assist';
import { dashboardScope } from '../ai/scope';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import { addView, asView, WorkflowViews } from '../core/workflow-views';
import type { DashboardTile, TileSpec } from '../data/dashboard-types';
import { RequestCache } from '../data/request-cache';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';
import { canEdit, DashboardStore } from './dashboard-store';
import { folderNames, groupByFolder } from './folders';
import { applyFilters, DashboardFilters, filtersFromSaved, hasFilters, savedFilters } from './spec';
import { describeSpec, GRID_COLUMNS } from './tile-data';

export const CHAT_WIDTH = { min: 320, max: 640, initial: 400 };
const PREFS = 'daph.ai.layout';

export interface DashboardPageState {
  /** The filters the URL sets; they win over the saved ones. */
  urlFilters: DashboardFilters;
  adding: boolean;
  /** The tile "Edit tile" is changing. */
  editing: DashboardTile | null;
  choosing: boolean;
  sharing: boolean;
  renaming: boolean;
  /** The tile shown large, by id. */
  expanded: string | null;
  /** The tile that just arrived or was asked for: outlined for a moment. */
  fresh: string | null;
  /** The last removed tile, for a few seconds, so a removal can be undone. */
  undo: { tile: DashboardTile; index: number } | null;
  /** What saving a tile to its workflow said. */
  notice: string | null;
  collapsed: boolean;
  chatWidth: number;
}

export type DashboardPageEvent =
  /** The route names a dashboard (or none): load the list the first time, open that one later. */
  | { type: 'routed'; id: string | null }
  | { type: 'urlFiltersRead'; filters: DashboardFilters }
  | { type: 'filtersChanged'; filters: DashboardFilters }
  | { type: 'dashboardPicked'; id: string }
  | { type: 'addFormShown'; shown: boolean }
  | { type: 'editFormShown'; tile: DashboardTile | null }
  | { type: 'chooserShown'; shown: boolean }
  | { type: 'shareShown'; shown: boolean }
  | { type: 'renameShown'; shown: boolean }
  | { type: 'renamed'; title: string }
  | { type: 'folderPicked'; name: string }
  | { type: 'copyPressed' }
  | { type: 'deleteConfirmed' }
  | { type: 'tileExpanded'; id: string | null }
  | { type: 'tileFlashed'; id: string }
  | { type: 'flashEnded' }
  | { type: 'tileAdded'; tile: DashboardTile }
  | { type: 'tileSaved'; tile: DashboardTile }
  | { type: 'tileRemoved'; tile: DashboardTile; index: number }
  | { type: 'undoPressed' }
  | { type: 'undoExpired' }
  | { type: 'tileMoved'; id: string; index: number }
  | { type: 'tileResized'; id: string; width: number; height: number | null }
  | { type: 'tileRecharted'; id: string; chart: Parameters<DashboardStore['setChart']>[1] }
  | { type: 'savedAsView'; spec: TileSpec }
  | { type: 'noticeShown'; text: string | null }
  | { type: 'chatCollapsed'; collapsed: boolean }
  /** While the divider is dragged; `chatWidthSet` keeps the width. */
  | { type: 'chatDragged'; width: number }
  | { type: 'chatWidthSet'; width: number };

const FILTER_PARAMS = { range: null, from: null, to: null, wf: null, t: null };

@Injectable()
export class DashboardPageBloc extends Bloc<DashboardPageEvent, DashboardPageState> {
  private readonly dashboards = inject(DashboardStore);
  private readonly router = inject(Router);
  private readonly requestCache = inject(RequestCache);
  private readonly clock = inject(DataClock);
  private readonly workflowViews = inject(WorkflowViews);
  private readonly workspaces = inject(WorkspaceStore).workspaces;

  private loaded = false;
  private undoTimer?: ReturnType<typeof setTimeout>;
  private flashTimer?: ReturnType<typeof setTimeout>;

  readonly current = this.dashboards.current;
  readonly list = this.dashboards.list;
  readonly loading = this.dashboards.loading;
  readonly loadError = this.dashboards.error;
  readonly tileIds = this.dashboards.tileIds;

  readonly tiles = computed(() => this.dashboards.current()?.tiles ?? []);
  /** The owner, or someone with edit access: may change tiles, title and filters. */
  readonly canEdit = computed(() => canEdit(this.dashboards.current()));
  readonly groups = computed(() => groupByFolder(this.dashboards.list()));
  /** The filter bar: the dashboard's saved filters, unless the URL sets some (a link from elsewhere). */
  readonly filters = computed<DashboardFilters>(() => {
    const url = this.state().urlFilters;
    return hasFilters(url) ? url : filtersFromSaved(this.dashboards.current()?.filters);
  });
  /** Each tile as the filter bar shows it, by id. The saved tiles stay as they are. */
  readonly shown = computed(() => {
    const filters = this.filters();
    return new Map(
      this.tiles().map((t) => {
        const r = applyFilters(t.spec, filters);
        return [t.id, { tile: { ...t, spec: r.spec }, kept: r.kept }];
      }),
    );
  });
  readonly countLabel = computed(() => {
    const n = this.tiles().length;
    return n === 1 ? '1 tile' : `${n} tiles`;
  });
  /** Empty places at the end of the grid, so there is always room to add to; the first row when empty. */
  readonly slots = computed(() => {
    const tiles = this.tiles();
    if (tiles.length === 0) return [GRID_COLUMNS / 2, GRID_COLUMNS / 2];
    // The grid fills left to right, top to bottom, without backfilling: a tile goes to the right of the one before
    // it when it fits, else to a new row. So only the last row has free room, and the slots sit there.
    let used = 0;
    for (const t of tiles) {
      const w = Math.min(GRID_COLUMNS, Math.max(1, Number(t.width) || GRID_COLUMNS / 2));
      used = used > 0 && used + w <= GRID_COLUMNS ? used + w : w;
    }
    const free = GRID_COLUMNS - used;
    return free >= 3 ? [free] : [];
  });
  readonly context = computed<DashboardContext | null>(() => {
    const d = this.dashboards.current();
    return d
      ? {
          title: d.title,
          tiles: d.tiles.map((t) => ({
            title: t.spec.title,
            kind: t.spec.kind,
            scope: describeSpec(t.spec),
          })),
        }
      : null;
  });
  /** The filter bar's time window and filters, anchored to DataClock, for the assistant. */
  readonly scope = computed(() => {
    const presets = new Set(this.workspaces().map((w) => w.preset));
    return dashboardScope(
      this.filters(),
      this.clock.at(),
      presets.size === 1 ? [...presets][0]! : null,
    );
  });
  /** Where the tiles' numbers end: now, or the newest data when that is older (with its year then). */
  readonly stamp = computed(() => {
    this.requestCache.version();
    const now = Math.floor(Date.now() / 1000);
    const at = this.clock.at(now);
    return new Date(at * 1000).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      ...(at < now ? { year: 'numeric' } : {}),
      hour: '2-digit',
      minute: '2-digit',
    });
  });
  readonly expandedIndex = computed(() =>
    this.tiles().findIndex((t) => t.id === this.state().expanded),
  );
  /** The expanded tile, as the filter bar shows it. */
  readonly expandedTile = computed(() => {
    const t = this.tiles()[this.expandedIndex()];
    return t ? (this.shown().get(t.id)?.tile ?? t) : null;
  });

  constructor() {
    void inject(AssistService).check();
    const prefs = readPrefs();
    super({
      urlFilters: {},
      adding: false,
      editing: null,
      choosing: false,
      sharing: false,
      renaming: false,
      expanded: null,
      fresh: null,
      undo: null,
      notice: null,
      collapsed: prefs.collapsed ?? false,
      chatWidth: clampWidth(prefs.chatWidth ?? CHAT_WIDTH.initial),
    });
    inject(DestroyRef).onDestroy(() => {
      clearTimeout(this.undoTimer);
      clearTimeout(this.flashTimer);
    });
  }

  protected reduce(state: DashboardPageState, event: DashboardPageEvent): DashboardPageState {
    switch (event.type) {
      case 'urlFiltersRead':
        return { ...state, urlFilters: event.filters };
      case 'addFormShown':
        return { ...state, adding: event.shown };
      case 'editFormShown':
        return { ...state, editing: event.tile };
      case 'chooserShown':
        return { ...state, choosing: event.shown };
      case 'shareShown':
        return { ...state, sharing: event.shown };
      case 'renameShown':
        return { ...state, renaming: event.shown };
      case 'renamed':
        return state.renaming ? { ...state, renaming: false } : state;
      case 'tileExpanded':
        return { ...state, expanded: event.id };
      case 'tileFlashed':
        return { ...state, fresh: event.id };
      case 'flashEnded':
        return { ...state, fresh: null };
      case 'tileAdded':
        return { ...state, adding: false };
      case 'tileSaved':
        return { ...state, editing: null };
      case 'tileRemoved':
        return { ...state, undo: { tile: event.tile, index: event.index } };
      case 'undoPressed':
      case 'undoExpired':
        return state.undo ? { ...state, undo: null } : state;
      case 'noticeShown':
        return { ...state, notice: event.text };
      case 'chatCollapsed':
        return { ...state, collapsed: event.collapsed };
      case 'chatDragged':
      case 'chatWidthSet':
        return { ...state, chatWidth: clampWidth(event.width) };
      default:
        return state;
    }
  }

  override add(event: DashboardPageEvent): void {
    // The removed tile is read before the reducer drops it.
    const undo = this.state().undo;
    const renaming = this.state().renaming;
    super.add(event);
    if (event.type === 'undoPressed' && undo)
      void this.dashboards.insertTile(undo.tile, undo.index);
    if (event.type === 'renamed' && renaming) void this.dashboards.rename(event.title);
  }

  protected override handle(event: DashboardPageEvent, state: DashboardPageState): void {
    switch (event.type) {
      case 'routed':
        this.open(event.id);
        break;
      case 'filtersChanged':
        this.keepFilters(event.filters);
        break;
      case 'dashboardPicked':
        this.dashboards.select(event.id);
        break;
      case 'folderPicked':
        void this.dashboards.setFolder(event.name);
        break;
      case 'copyPressed':
        void this.dashboards.copy();
        break;
      case 'deleteConfirmed':
        void this.remove();
        break;
      case 'tileFlashed':
        clearTimeout(this.flashTimer);
        this.flashTimer = setTimeout(() => this.add({ type: 'flashEnded' }), 2400);
        break;
      case 'tileAdded':
        void this.dashboards.addTile(event.tile);
        break;
      case 'tileSaved':
        void this.dashboards.replaceTile(event.tile);
        break;
      case 'tileRemoved':
        void this.dashboards.removeTile(event.tile.id);
        clearTimeout(this.undoTimer);
        this.undoTimer = setTimeout(() => this.add({ type: 'undoExpired' }), 6000);
        break;
      case 'tileMoved':
        void this.dashboards.moveTileTo(event.id, event.index);
        break;
      case 'tileResized':
        void this.dashboards.resizeTile(event.id, event.width, event.height);
        break;
      case 'tileRecharted':
        void this.dashboards.setChart(event.id, event.chart);
        break;
      case 'savedAsView':
        void this.saveAsView(event.spec);
        break;
      case 'chatCollapsed':
      case 'chatWidthSet':
        savePrefs({ collapsed: state.collapsed, chatWidth: state.chatWidth });
        break;
    }
  }

  folderNames(): string[] {
    return folderNames(this.dashboards.list());
  }

  private open(id: string | null): void {
    if (!this.loaded) {
      this.loaded = true;
      void this.dashboards.load(id);
      return;
    }
    // A link to another dashboard reuses the page: open the dashboard it names.
    if (!id || this.dashboards.loading() || id === this.dashboards.current()?.id) return;
    if (this.dashboards.list().some((d) => d.id === id)) this.dashboards.select(id);
    else void this.dashboards.load(id);
  }

  /**
   * Saves the filter bar with the dashboard, and drops filters the URL set, so the saved ones show. On another
   * user's shared dashboard, or before the user has any dashboard to save them in, the filters stay in the URL only.
   */
  private keepFilters(f: DashboardFilters): void {
    if (!this.canEdit() || !this.dashboards.current()) {
      void this.router.navigate([], {
        queryParams: {
          range: f.range ?? null,
          from: f.from ?? null,
          to: f.to ?? null,
          wf: f.workflows?.length ? f.workflows.join(',') : null,
          t: f.terminal ?? null,
        },
        queryParamsHandling: 'merge',
      });
      return;
    }
    void this.dashboards.setFilters(hasFilters(f) ? savedFilters(f) : null);
    if (hasFilters(this.state().urlFilters))
      void this.router.navigate([], {
        queryParams: FILTER_PARAMS,
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
  }

  private async remove(): Promise<void> {
    await this.dashboards.remove();
    if (!this.dashboards.current())
      void this.router.navigate(['/dashboards'], { replaceUrl: true });
  }

  /** Saves the tile's own spec (not the filter bar's) as a view of its workflow. */
  private async saveAsView(spec: TileSpec): Promise<void> {
    const wf = spec.workflow;
    const view = wf ? asView(spec, wf) : null;
    if (!wf || !view || typeof view === 'string') return;
    try {
      const revision = await this.workflowViews.change(wf, addView(view));
      const text = `Saved “${spec.title}” as a view of ${wf} (revision ${revision}).`;
      this.add({ type: 'noticeShown', text });
    } catch (e) {
      this.add({ type: 'noticeShown', text: (e as Error).message });
    }
  }
}

interface Prefs {
  collapsed?: boolean;
  chatWidth?: number;
}

function readPrefs(): Prefs {
  try {
    return (JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Prefs) ?? {};
  } catch {
    return {};
  }
}

function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS, JSON.stringify(p));
  } catch {
    // Private windows may refuse storage; the layout then resets on reload.
  }
}

const clampWidth = (px: number) => Math.min(CHAT_WIDTH.max, Math.max(CHAT_WIDTH.min, px));
