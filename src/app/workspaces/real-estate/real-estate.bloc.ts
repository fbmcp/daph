// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { figureLook, lookOf } from '../../look/look';
import type { More } from '../../ui/more-rows';
import { DrillContext } from '../shared/drill-context';
import { queryRead, sameRequest } from '../shared/query-read';
import { WorkspaceDef } from '../shared/workspace-resolver';
import {
  activeFilters,
  buildRealEstateKpis,
  buildRealEstateTrend,
  buildValuationGrid,
  compQuery,
  compRows,
  compTabs,
  countiesQuery,
  DEFAULT_REAL_ESTATE_CONFIG,
  geoQuery,
  geoRows,
  geoTabs,
  ledgerAttrs,
  priceBandQuery,
  priceBandRows,
  primaryGeo,
  RealEstateConfig,
  RealEstateScope,
  resolveRealEstateRoles,
  saleFields,
  summaryQuery,
  trendQuery,
  valuationQuery,
} from './real-estate-model';

/** What the dashboard holds itself. The scope (range, county, filters, search, row) is the URL's. */
export interface RealEstateState {
  workspace: WorkspaceDef;
  config: Partial<RealEstateConfig>;
  trendMode: 'volume' | 'median';
  /** The picked tab; null is the first one. */
  geoField: string | null;
  geoMetric: 'n' | 'p50';
  compField: string | null;
}

/** The reads that can have more than the page asked for at first. */
export type RealEstateList = 'trend' | 'geo' | 'band' | 'valuation' | 'comp';

export type RealEstateEvent =
  | { type: 'opened'; workspace: WorkspaceDef; config: Partial<RealEstateConfig> }
  | { type: 'trendModeSet'; mode: RealEstateState['trendMode'] }
  | { type: 'geoTabPicked'; field: string }
  | { type: 'geoMetricSet'; metric: RealEstateState['geoMetric'] }
  | { type: 'compTabPicked'; field: string }
  | { type: 'geoPicked'; value: string }
  | { type: 'priceBandPicked'; value: string }
  | { type: 'compPicked'; value: string }
  | { type: 'rangePicked'; from: number; to: number }
  | { type: 'searchTyped'; text: string }
  | { type: 'rowOpened'; row: string }
  | { type: 'morePressed'; list: RealEstateList; how: More }
  | { type: 'rowClosed' };

const NO_WORKSPACE: WorkspaceDef = {
  slug: '',
  title: '',
  preset: 'real-estate',
  inferred: true,
  defaultRange: 'all',
  entityLabel: '',
  sourceLabel: '',
  workflows: [],
  ruleSets: [],
};

@Injectable()
export class RealEstateBloc extends Bloc<RealEstateEvent, RealEstateState> {
  private readonly drill = inject(DrillContext);

  readonly workspace = computed(() => this.state().workspace);
  private readonly config = computed(() => ({
    ...DEFAULT_REAL_ESTATE_CONFIG,
    ...this.state().config,
  }));
  readonly roles = computed(() => resolveRealEstateRoles(this.workspace()));
  readonly url = this.drill.state;

  private readonly bounds = computed(() => this.drill.bounds(this.workspace().defaultRange));
  readonly fromSec = computed(() => seconds(this.bounds().fromIso));
  readonly toSec = computed(() => seconds(this.bounds().toIso));
  readonly untimed = computed(() => this.bounds().range === 'all');
  private readonly scope = computed<RealEstateScope>(
    () => ({
      from: this.bounds().fromIso,
      to: this.bounds().toIso,
      filters: activeFilters(this.roles(), this.url()),
    }),
    { equal: sameRequest },
  );

  readonly geoTabs = computed(() => geoTabs(this.roles()));
  readonly geoField = computed(() => this.state().geoField ?? primaryGeo(this.roles()));
  readonly compField = computed(() => this.state().compField ?? this.roles().propertyTypeField);
  readonly geoLabel = computed(
    () => this.geoTabs().find((t) => t.field === this.geoField())?.label ?? this.geoField(),
  );
  /** What the entity picker lists: the top geographic level. */
  readonly topGeoLabel = computed(
    () => this.geoTabs().find((t) => t.field === primaryGeo(this.roles()))?.label ?? 'Region',
  );
  /** The field the picked entity is a value of: the top geographic level. */
  readonly topGeoField = computed(() => primaryGeo(this.roles()));
  readonly compTabs = computed(() => compTabs(this.roles()));
  readonly compLabel = computed(
    () => this.compTabs().find((t) => t.field === this.compField())?.label ?? this.compField(),
  );

  /** What the rows and the columns of the price grid are. */
  readonly gridNames = computed(() =>
    this.compTabs()
      .slice(0, 2)
      .map((t) => t.label),
  );
  readonly saleFields = computed(() => saleFields(this.roles()));

  private readonly countyRead = queryRead(() => countiesQuery(this.roles()));
  private readonly summaryRead = queryRead(() => summaryQuery(this.roles(), this.scope()));
  private readonly trendRead = queryRead(() =>
    trendQuery(this.roles(), this.scope(), this.config()),
  );
  private readonly geoRead = queryRead(() =>
    geoQuery(this.roles(), this.scope(), this.geoField(), this.state().geoMetric, this.config()),
  );
  private readonly bandRead = queryRead(() =>
    priceBandQuery(this.roles(), this.scope(), this.config()),
  );
  private readonly valuationRead = queryRead(() =>
    valuationQuery(this.roles(), this.scope(), this.config()),
  );
  private readonly compRead = queryRead(() =>
    compQuery(this.roles(), this.scope(), this.compField(), this.config()),
  );

  /** How much of each list is read, of how many. */
  readonly parts = {
    trend: this.trendRead,
    geo: this.geoRead,
    band: this.bandRead,
    valuation: this.valuationRead,
    comp: this.compRead,
  };

  readonly counties = computed(() =>
    (this.countyRead.value()?.rows ?? []).map((r) => r.keys[0] ?? '').filter(Boolean),
  );
  readonly kpis = computed(() => {
    const res = this.summaryRead.value();
    return buildRealEstateKpis({
      overall: res?.overall,
      totalRows: res?.totalRows ?? null,
      currency: this.roles().currency,
    });
  });
  readonly trendLoading = this.trendRead.loading;
  readonly trendChart = computed(() =>
    buildRealEstateTrend(this.trendRead.value(), this.state().trendMode),
  );
  readonly geoLoading = this.geoRead.loading;
  readonly geoRows = computed(() =>
    geoRows(
      this.geoRead.value(),
      this.roles(),
      this.geoField(),
      this.state().geoMetric,
      this.url(),
    ),
  );
  readonly bandLoading = this.bandRead.loading;
  readonly bandRows = computed(() =>
    priceBandRows(this.bandRead.value(), this.roles(), this.url()),
  );
  readonly valuationLoading = this.valuationRead.loading;
  readonly valuationGrid = computed(() =>
    buildValuationGrid(this.valuationRead.value(), this.gridNames()[0]!, this.gridNames()[1]!),
  );
  readonly compLoading = this.compRead.loading;
  readonly compRows = computed(() =>
    compRows(this.compRead.value(), this.roles(), this.compField(), this.url()),
  );
  readonly ledgerAttrs = computed(() => ledgerAttrs(this.roles(), this.url()));

  /** What "Look closer" opens for each chart: the query it was drawn with. */
  readonly looks = computed(() => ({
    trend: lookOf(this.trendRead.query(), this.state().trendMode === 'median' ? 'p50' : 'n'),
    geo: lookOf(this.geoRead.query()),
    band: lookOf(this.bandRead.query()),
    valuation: lookOf(this.valuationRead.query()),
    comp: lookOf(this.compRead.query()),
  }));
  readonly kpiLooks = computed(() => {
    const q = this.summaryRead.query();
    return {
      median: figureLook(q, 'p50'),
      avg: figureLook(q, 'avg'),
      value: figureLook(q, 'sum'),
      volume: figureLook(q, 'n'),
      p90: figureLook(q, 'p90'),
    };
  });

  /** True when a read failed; its panel then shows no data. */
  readonly failed = computed(() =>
    [
      this.countyRead,
      this.summaryRead,
      this.trendRead,
      this.geoRead,
      this.bandRead,
      this.valuationRead,
      this.compRead,
    ].some((r) => r.failed()),
  );

  constructor() {
    super({
      workspace: NO_WORKSPACE,
      config: {},
      trendMode: 'volume',
      geoField: null,
      geoMetric: 'n',
      compField: null,
    });
  }

  protected reduce(state: RealEstateState, event: RealEstateEvent): RealEstateState {
    switch (event.type) {
      case 'opened': {
        const { workspace, config } = event;
        if (workspace === state.workspace && config === state.config) return state;
        return { ...state, workspace, config };
      }
      case 'trendModeSet':
        return { ...state, trendMode: event.mode };
      case 'geoTabPicked':
        return { ...state, geoField: event.field };
      case 'geoMetricSet':
        return { ...state, geoMetric: event.metric };
      case 'compTabPicked':
        return { ...state, compField: event.field };
      default:
        return state;
    }
  }

  /** Events that change the scope navigate; the new URL then flows back into the selectors. */
  protected override handle(event: RealEstateEvent): void {
    switch (event.type) {
      case 'geoPicked':
        // The first level is the URL's entity; the levels below it are filters.
        if (this.geoField() === primaryGeo(this.roles())) {
          this.drill.setEntity(this.url().entity === event.value ? undefined : event.value);
        } else {
          this.drill.toggleDim(this.geoField(), event.value);
        }
        break;
      case 'priceBandPicked':
        this.drill.toggleDim(this.roles().priceBandField, event.value);
        break;
      case 'compPicked':
        this.drill.toggleDim(this.compField(), event.value);
        break;
      case 'rangePicked':
        this.drill.zoom(iso(event.from), iso(event.to));
        break;
      case 'morePressed':
        this.parts[event.list].more(event.how);
        break;
      case 'searchTyped':
        this.drill.setSearch(event.text);
        break;
      case 'rowOpened':
        this.drill.openRow(event.row);
        break;
      case 'rowClosed':
        this.drill.closeRow();
        break;
    }
  }
}

const seconds = (isoTime: string | undefined) =>
  isoTime ? Math.floor(Date.parse(isoTime) / 1000) : 0;
const iso = (sec: number) => new Date(sec * 1000).toISOString();
