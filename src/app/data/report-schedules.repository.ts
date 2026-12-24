// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  listReportSchedules,
  produceReport,
  storeReportSchedule,
} from '../api/generated/functions';
import type { ReportDocument, ReportSchedule } from './models/reports';

/** Which schedule: one cadence of one workspace. */
export type ReportScheduleKey = Pick<ReportSchedule, 'preset' | 'workspace' | 'cadence'>;

/** The automatic reports' schedules in fbmcp-c (`/report-schedules`). The reports are report documents. */
@Injectable({ providedIn: 'root' })
export class ReportSchedulesRepository {
  private readonly api = inject(Api);

  async list(): Promise<ReportSchedule[]> {
    return (await this.api.invoke(listReportSchedules)) as ReportSchedule[];
  }

  async store(
    key: ReportScheduleKey,
    settings: Pick<ReportSchedule, 'enabled' | 'useAi'>,
  ): Promise<ReportSchedule> {
    const { preset, workspace, cadence } = key;
    return (await this.api.invoke(storeReportSchedule, {
      body: { preset, workspace, cadence, enabled: settings.enabled, useAi: settings.useAi },
    })) as ReportSchedule;
  }

  /** Makes the report of the period that holds `day` (UTC `YYYY-MM-DD`), or of the last one with data. */
  async produce(key: ReportScheduleKey, day: string | null): Promise<ReportDocument> {
    const { preset, workspace, cadence } = key;
    return (await this.api.invoke(produceReport, {
      body: { preset, workspace, cadence, ...(day ? { day } : {}) },
    })) as unknown as ReportDocument;
  }
}
