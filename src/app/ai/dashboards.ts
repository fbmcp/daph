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
  updateDashboard,
} from '../api/generated/functions';
import { DashboardDto, DashboardTile } from '../api/generated/models';

/**
 * The user's AI dashboards, saved in fbmcp-c (one owner each). Every change is a PUT with If-Match;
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
      const pick = list.find((d) => d.id === id) ?? list[0] ?? null;
      this.current.set(pick);
    } catch (e) {
      this.error.set(message(e));
    } finally {
      this.loading.set(false);
    }
  }

  async create(title: string, tiles: DashboardTile[] = []): Promise<DashboardDto | null> {
    try {
      const d = await this.api.invoke(createDashboard, { body: { title, tiles } });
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

  /** Adds a tile to the open dashboard, or makes a first dashboard for it. */
  async addTile(tile: DashboardTile): Promise<boolean> {
    if (!this.current()) return (await this.create('My dashboard', [tile])) !== null;
    return this.change((d) => ({ title: d.title, tiles: [...d.tiles, tile] }));
  }

  removeTile(id: string): Promise<boolean> {
    return this.change((d) => ({ title: d.title, tiles: d.tiles.filter((t) => t.id !== id) }));
  }

  /** Moves a tile one place earlier (-1) or later (+1). */
  moveTile(id: string, by: -1 | 1): Promise<boolean> {
    return this.change((d) => {
      const tiles = [...d.tiles];
      const i = tiles.findIndex((t) => t.id === id);
      const j = i + by;
      if (i < 0 || j < 0 || j >= tiles.length) return null;
      [tiles[i], tiles[j]] = [tiles[j], tiles[i]];
      return { title: d.title, tiles };
    });
  }

  resizeTile(id: string, width: number): Promise<boolean> {
    return this.change((d) => ({
      title: d.title,
      tiles: d.tiles.map((t) => (t.id === id ? { ...t, width } : t)),
    }));
  }

  rename(title: string): Promise<boolean> {
    return this.change((d) => (title.trim() && title !== d.title ? { title: title.trim(), tiles: d.tiles } : null));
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

  /** Saves `edit` of the open dashboard; on 412 reads it again and applies the edit once more. */
  private async change(
    edit: (d: DashboardDto) => { title: string; tiles: DashboardTile[] } | null,
  ): Promise<boolean> {
    let d = this.current();
    for (let attempt = 0; d && attempt < 2; attempt++) {
      const body = edit(d);
      if (!body) return true;
      try {
        const saved = await this.api.invoke(updateDashboard, {
          dashboardId: d.id,
          'If-Match': d.eTag,
          body,
        });
        this.put(saved);
        this.error.set(null);
        return true;
      } catch (e) {
        if (e instanceof HttpErrorResponse && e.status === 412 && attempt === 0) {
          d = await this.api.invoke(getDashboard, { dashboardId: d.id });
          this.put(d);
          continue;
        }
        this.error.set(message(e));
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
    const errors = (e.error as { errors?: Record<string, string[]> } | null)?.errors;
    const first = errors && Object.entries(errors)[0];
    if (first) return `${first[0]}: ${first[1][0]}`;
    return `fbmcp-c answered with HTTP ${e.status}.`;
  }
  return 'Something went wrong.';
}
