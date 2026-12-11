// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getRow, getRowAttrs, getRowSeries, searchRows } from '../api/generated/functions';
import type { GetRowSeries$Params, SearchRows$Params } from '../api/generated/functions';
import type { PageOfOfRowDto } from '../api/generated/models';
import type { Row, RowAttr, RowPage, RowSeries } from './models/records';

/** Rows, one page or one record at a time. Never cached. */
@Injectable({ providedIn: 'root' })
export class RecordsRepository {
  private readonly api = inject(Api);

  rows(params: SearchRows$Params): Promise<RowPage> {
    return this.api.invoke(searchRows, params);
  }

  row(id: number | string): Promise<Row> {
    return this.api.invoke(getRow, { id: Number(id) });
  }

  /** The attribute names a workflow's rows have. */
  attrs(workflow: string): Promise<RowAttr[]> {
    return this.api.invoke(getRowAttrs, { Workflow: workflow });
  }

  /** Counts over time, split by one attribute. */
  series(params: GetRowSeries$Params): Promise<RowSeries> {
    return this.api.invoke(getRowSeries, params);
  }
}
