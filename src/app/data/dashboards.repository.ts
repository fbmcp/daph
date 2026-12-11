// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  checkTile,
  createDashboard,
  deleteDashboard,
  getDashboard,
  listDashboards,
  listDashboardShares,
  storeDashboardShares,
  updateDashboard,
} from '../api/generated/functions';
import type { CreateDashboard$Params } from '../api/generated/functions';
import type { UpdateDashboard$Params } from '../api/generated/functions';
import type { DashboardDto, DashboardShareDto, TileSpec } from '../data/dashboard-types';

/** Saved dashboards, who they are shared with, and fbmcp-c's check of a tile. Never cached. */
@Injectable({ providedIn: 'root' })
export class DashboardsRepository {
  private readonly api = inject(Api);

  list(): Promise<DashboardDto[]> {
    return this.api.invoke(listDashboards);
  }

  get(dashboardId: string): Promise<DashboardDto> {
    return this.api.invoke(getDashboard, { dashboardId });
  }

  create(body: CreateDashboard$Params['body']): Promise<DashboardDto> {
    return this.api.invoke(createDashboard, { body });
  }

  /** Replaces a dashboard; fails with 412 when `eTag` is not its newest. */
  update(
    dashboardId: string,
    eTag: string,
    body: UpdateDashboard$Params['body'],
  ): Promise<DashboardDto> {
    return this.api.invoke(updateDashboard, { dashboardId, 'If-Match': eTag, body });
  }

  async remove(dashboardId: string): Promise<void> {
    await this.api.invoke(deleteDashboard, { dashboardId });
  }

  shares(dashboardId: string): Promise<DashboardShareDto[]> {
    return this.api.invoke(listDashboardShares, { dashboardId });
  }

  async storeShares(
    dashboardId: string,
    shares: Pick<DashboardShareDto, 'userId' | 'access'>[],
  ): Promise<void> {
    await this.api.invoke(storeDashboardShares, {
      dashboardId,
      body: { shares: shares.map((s) => ({ ...s, name: null })) },
    });
  }

  /** The tile's spec as fbmcp-c accepts it. */
  checkTile(spec: TileSpec): Promise<TileSpec> {
    return this.api.invoke(checkTile, { body: spec });
  }
}
