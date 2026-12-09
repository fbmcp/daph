// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  createDashboard,
  deleteDashboard,
  getDashboard,
  listDashboards,
  storeDashboardShares,
  updateDashboard,
} from '../api/generated/functions';
import {
  DashboardDto,
  DashboardFilters,
  DashboardShareDto,
  DashboardTile,
  DashboardVisibility,
  TileChart,
} from '../api/generated/models';
import { cleanFolder } from './folders';
import { newTileId } from './spec';

/** What one save changes: the title and tiles, and the filters when given (else they stay). */
interface Save {
  title: string;
  tiles: DashboardTile[];
  filters?: DashboardFilters | null;
  visibility?: DashboardVisibility;
  folder?: string | null;
}

/** The owner and users the owner gave edit access change a dashboard; everyone else only reads it. */
export function canEdit(d: Pick<DashboardDto, 'access'> | null | undefined): boolean {
  return !d || d.access === 'owner' || d.access === 'edit';
}

/**
 * The user's dashboards, and those others share with them (to read, or to edit), saved in fbmcp-c (one owner each). Every change is a PUT with If-Match;
 * when another tab changed the dashboard first (412), the change is applied again to the newer copy.
 */
@Injectable({ providedIn: 'root' })
export class DashboardStore {
  private readonly api = inject(Api);

  readonly list = signal<DashboardDto[]>([]);
  readonly current = signal<DashboardDto | null>(null);
  readonly loading = signal(true);
  readonly error = signal<string | null>(null);
  readonly tileIds = computed(() => new Set(this.current()?.tiles.map((t) => t.id)));

  async load(id: string | null): Promise<void> {
    this.loading.set(true);
    this.error.set(null);
    try {
      const list = await this.api.invoke(listDashboards);
      this.list.set(list);
      this.saved = new Map(list.map((d) => [d.id, d]));
      const pick = list.find((d) => d.id === id) ?? list[0] ?? null;
      this.current.set(pick);
    } catch (e) {
      this.error.set(message(e));
    } finally {
      this.loading.set(false);
    }
  }

  async create(
    title: string,
    tiles: DashboardTile[] = [],
    filters: DashboardFilters | null = null,
  ): Promise<DashboardDto | null> {
    try {
      const d = await this.api.invoke(createDashboard, { body: { title, tiles, filters } });
      this.saved.set(d.id, d);
      this.list.update((l) => [...l, d]);
      this.current.set(d);
      return d;
    } catch (e) {
      this.error.set(message(e));
      return null;
    }
  }

  select(id: string): void {
    this.current.set(this.list().find((d) => d.id === id) ?? null);
  }

  /**
   * Adds a tile to the open dashboard, or makes a first dashboard for it (also when the open one is another
   * user's shared dashboard).
   */
  async addTile(tile: DashboardTile): Promise<boolean> {
    // Tiles kept together ("Add all") come while the first dashboard is still being made: they wait for it and join
    // it, instead of each making a dashboard of its own.
    while (this.starting) await this.starting;
    const d = this.current();
    // No dashboard yet: there is nothing to update, so the tile starts the first one.
    if (!d || !canEdit(d)) {
      const made = this.create('My dashboard', [tile]);
      this.starting = made.then(
        () => undefined,
        () => undefined,
      );
      try {
        return (await made) !== null;
      } finally {
        this.starting = null;
      }
    }
    return this.change((d) => ({ title: d.title, tiles: [...d.tiles, tile] }));
  }

  /** Puts a changed tile in place of the one with its id, keeping its place and size. */
  replaceTile(tile: DashboardTile): Promise<boolean> {
    return this.change((d) => ({
      title: d.title,
      tiles: d.tiles.map((t) => (t.id === tile.id ? tile : t)),
    }));
  }

  removeTile(id: string): Promise<boolean> {
    return this.change((d) => ({ title: d.title, tiles: d.tiles.filter((t) => t.id !== id) }));
  }

  /** Puts a tile back at a place, for example to undo its removal. */
  insertTile(tile: DashboardTile, index: number): Promise<boolean> {
    return this.change((d) => {
      if (d.tiles.some((t) => t.id === tile.id)) return null;
      const tiles = [...d.tiles];
      tiles.splice(Math.max(0, Math.min(index, tiles.length)), 0, tile);
      return { title: d.title, tiles };
    });
  }

  /** Moves a tile to a place in the order (after a drag, or "Move to the start"). */
  moveTileTo(id: string, index: number): Promise<boolean> {
    return this.change((d) => {
      const i = d.tiles.findIndex((t) => t.id === id);
      const j = Math.max(0, Math.min(index, d.tiles.length - 1));
      if (i < 0 || i === j) return null;
      const tiles = [...d.tiles];
      const [tile] = tiles.splice(i, 1);
      tiles.splice(j, 0, tile);
      return { title: d.title, tiles };
    });
  }

  /** Draws a tile as another chart (null: the usual chart for its kind). The data it reads stays the same. */
  setChart(id: string, chart: TileChart | null): Promise<boolean> {
    return this.change((d) => ({
      title: d.title,
      tiles: d.tiles.map((t) => (t.id === id ? { ...t, spec: { ...t.spec, chart } } : t)),
    }));
  }

  /** A new width (columns of 12) and height (rows of 40 px; null: as tall as the content). */
  resizeTile(id: string, width: number, height: number | null = null): Promise<boolean> {
    return this.change((d) => ({
      title: d.title,
      tiles: d.tiles.map((t) => (t.id === id ? { ...t, width, height } : t)),
    }));
  }

  /** Who the open dashboard is shared with by name (owner only): replaces the list. */
  async setShares(shares: Pick<DashboardShareDto, 'userId' | 'access'>[]): Promise<boolean> {
    const d = this.current();
    if (!d) return false;
    try {
      await this.api.invoke(storeDashboardShares, {
        dashboardId: d.id,
        body: { shares: shares.map((s) => ({ ...s, name: null })) },
      });
      const next = { ...(this.saved.get(d.id) ?? d), sharedWith: shares.length };
      this.saved.set(d.id, next);
      this.put({ ...d, sharedWith: shares.length });
      this.error.set(null);
      return true;
    } catch (e) {
      this.error.set(message(e));
      return false;
    }
  }

  /** Shares the open dashboard read-only with everyone, or makes it private again. */
  setVisibility(visibility: DashboardVisibility): Promise<boolean> {
    return this.change((d) =>
      d.visibility === visibility ? null : { title: d.title, tiles: d.tiles, visibility },
    );
  }

  /** Files the open dashboard in a folder (null: none). */
  setFolder(name: string | null): Promise<boolean> {
    const folder = cleanFolder(name);
    return this.change((d) =>
      (d.folder ?? null) === folder ? null : { title: d.title, tiles: d.tiles, folder },
    );
  }

  /** Makes the open dashboard (often another user's shared one) the user's own: same tiles and filters, private. */
  async copy(): Promise<DashboardDto | null> {
    const d = this.current();
    if (!d) return null;
    const title = (d.mine ? `${d.title} (copy)` : d.title).slice(0, 80);
    const tiles = d.tiles.map((t) => ({ ...t, id: newTileId() }));
    return this.create(title, tiles, d.filters ?? null);
  }

  /** Saves the filter bar with the open dashboard (null: none). */
  setFilters(filters: DashboardFilters | null): Promise<boolean> {
    return this.change((d) =>
      JSON.stringify(d.filters ?? null) === JSON.stringify(filters)
        ? null
        : { title: d.title, tiles: d.tiles, filters },
    );
  }

  rename(title: string): Promise<boolean> {
    return this.change((d) =>
      title.trim() && title !== d.title ? { title: title.trim(), tiles: d.tiles } : null,
    );
  }

  async remove(): Promise<void> {
    const d = this.current();
    if (!d) return;
    try {
      await this.api.invoke(deleteDashboard, { dashboardId: d.id });
      const rest = this.list().filter((x) => x.id !== d.id);
      this.list.set(rest);
      this.current.set(rest[0] ?? null);
    } catch (e) {
      this.error.set(message(e));
    }
  }

  /**
   * Saves `edit` of the open dashboard. The change shows at once (a drag must not jump back while it saves) and
   * goes back if the save fails. Changes save one after the other, so quick changes never refuse each other.
   * On 412 (another tab saved first) it reads the dashboard again and applies the edit once more.
   */
  private change(edit: (d: DashboardDto) => Save | null): Promise<boolean> {
    const shown = this.current();
    if (shown && !canEdit(shown)) {
      this.error.set(`“${shown.title}” is shared by ${shown.ownerName}. Make a copy to change it.`);
      return Promise.resolve(false);
    }
    const preview = shown && edit(shown);
    if (shown && preview) this.put({ ...shown, ...preview });
    this.pending++;
    const run = this.saving.then(() => this.save(edit, shown)).finally(() => this.pending--);
    this.saving = run.then(() => undefined);
    return run;
  }

  /** The first dashboard being made for a kept tile; tiles kept meanwhile join it. */
  private starting: Promise<void> | null = null;
  private saving: Promise<void> = Promise.resolve();
  /** Changes not saved yet, this one included. While others wait, the screen keeps showing them. */
  private pending = 0;
  /** The last copy fbmcp-c confirmed, with its ETag; `current` may already show changes still saving. */
  private saved = new Map<string, DashboardDto>();

  private async save(
    edit: (d: DashboardDto) => Save | null,
    shown: DashboardDto | null,
  ): Promise<boolean> {
    let d = shown && (this.saved.get(shown.id) ?? shown);
    for (let attempt = 0; d && attempt < 2; attempt++) {
      const changed = edit(d);
      if (!changed) return true;
      // Every save sends the whole dashboard: PUT replaces it, filters and sharing included.
      const body = {
        filters: d.filters ?? null,
        visibility: d.visibility,
        folder: d.folder ?? null,
        ...changed,
      };
      try {
        const saved = await this.api.invoke(updateDashboard, {
          dashboardId: d.id,
          'If-Match': d.eTag,
          body,
        });
        this.saved.set(saved.id, saved);
        if (this.pending === 1) this.put(saved);
        this.error.set(null);
        return true;
      } catch (e) {
        if (e instanceof HttpErrorResponse && e.status === 412 && attempt === 0) {
          d = await this.api.invoke(getDashboard, { dashboardId: d.id });
          this.saved.set(d.id, d);
          continue;
        }
        this.error.set(message(e));
        const back = this.saved.get(d.id) ?? d;
        this.put(back);
        return false;
      }
    }
    return false;
  }

  private put(d: DashboardDto): void {
    this.list.update((l) => l.map((x) => (x.id === d.id ? d : x)));
    if (this.current()?.id === d.id) this.current.set(d);
  }
}

function message(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 409) return 'You have the most dashboards allowed. Delete one first.';
    if (e.status === 403)
      return 'You do not have the access for that. Only its owner shares or deletes a dashboard, and only people with edit access change it. Make a copy to change it.';
    const errors = (e.error as { errors?: Record<string, string[]> } | null)?.errors;
    const first = errors && Object.entries(errors)[0];
    if (first) return `${first[0]}: ${first[1][0]}`;
    return `fbmcp-c answered with HTTP ${e.status}.`;
  }
  return 'Something went wrong.';
}
