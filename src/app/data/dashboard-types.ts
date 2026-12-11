// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The shapes of a saved dashboard and its tiles, as the rest of the portal imports them. They are fbmcp-c's DTOs
// unchanged, because a dashboard is stored as it is. What tiles read is not renamed here: it needs its own types.

export type {
  DashboardDto,
  DashboardFilters,
  DashboardShareDto,
  DashboardTile,
  DashboardVisibility,
  TileAgg,
  TileChart,
  TileFilterSpec,
  TileKind,
  TileSpec,
  TileSplit,
} from '../api/generated/models';
