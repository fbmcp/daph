// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import type { ReportSchedule } from '../data/models/reports';
import { problemMessage, problemText } from '../data/problem';
import { ReportScheduleKey, ReportSchedulesRepository } from '../data/report-schedules.repository';

/** A workspace's schedules: daily, weekly and monthly. */
export interface WorkspaceSchedules {
  key: string;
  preset: string;
  workspace: string;
  newestData: string | null;
  schedules: ReportSchedule[];
}

export interface SchedulesState {
  /** Null until they are read. */
  list: ReportSchedule[] | null;
  /** The schedule being saved, or whose report is being made. */
  busy: string | null;
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export type SchedulesEvent =
  | { type: 'loaded'; list: ReportSchedule[] }
  | {
      type: 'changed';
      schedule: ReportSchedule;
      change: Partial<Pick<ReportSchedule, 'enabled' | 'useAi'>>;
    }
  | { type: 'saved'; schedule: ReportSchedule }
  /** Makes the report of the period that holds `day` now; null is the last period with data. */
  | { type: 'produceRequested'; schedule: ReportSchedule; day: string | null }
  /** `undo` is the schedule as it was before the change that failed. */
  | { type: 'failed'; text: string; undo?: ReportSchedule };

export const scheduleKey = (s: ReportScheduleKey) => `${s.preset}/${s.workspace}/${s.cadence}`;

const withSchedule = (list: ReportSchedule[] | null, s: ReportSchedule): ReportSchedule[] =>
  (list ?? []).map((x) => (scheduleKey(x) === scheduleKey(s) ? s : x));

/** The automatic reports' schedules. A change is saved at once. */
@Injectable()
export class ReportSchedulesBloc extends Bloc<SchedulesEvent, SchedulesState> {
  private readonly repo = inject(ReportSchedulesRepository);
  private readonly router = inject(Router);

  readonly stored = resource({
    loader: async () => {
      const list = await this.repo.list();
      this.add({ type: 'loaded', list });
      return list;
    },
  });

  readonly workspaces = computed<WorkspaceSchedules[]>(() => {
    const groups = new Map<string, WorkspaceSchedules>();
    for (const s of this.state().list ?? []) {
      const key = `${s.preset}/${s.workspace}`;
      const g = groups.get(key) ?? {
        key,
        preset: s.preset,
        workspace: s.workspace,
        newestData: s.newestData ?? null,
        schedules: [],
      };
      g.schedules.push(s);
      groups.set(key, g);
    }
    return [...groups.values()];
  });

  constructor() {
    super({ list: null, busy: null, message: null });
  }

  protected reduce(state: SchedulesState, event: SchedulesEvent): SchedulesState {
    switch (event.type) {
      case 'loaded':
        return { ...state, list: event.list };
      case 'changed':
        // Shown at once, and put back when the save fails.
        return {
          list: withSchedule(state.list, { ...event.schedule, ...event.change }),
          busy: scheduleKey(event.schedule),
          message: null,
        };
      case 'produceRequested':
        return { ...state, busy: scheduleKey(event.schedule), message: null };
      case 'saved':
        return {
          list: withSchedule(state.list, event.schedule),
          busy: null,
          message: { kind: 'ok', text: 'Saved.' },
        };
      case 'failed':
        return {
          list: event.undo ? withSchedule(state.list, event.undo) : state.list,
          busy: null,
          message: { kind: 'error', text: event.text },
        };
    }
  }

  protected override handle(event: SchedulesEvent): void {
    if (event.type === 'changed')
      void this.save({ ...event.schedule, ...event.change }, event.schedule);
    if (event.type === 'produceRequested') void this.produce(event.schedule, event.day);
  }

  private async save(s: ReportSchedule, before: ReportSchedule): Promise<void> {
    try {
      this.add({ type: 'saved', schedule: await this.repo.store(s, s) });
    } catch (e) {
      this.add({
        type: 'failed',
        undo: before,
        text: problemMessage(e, 'The schedule could not be saved.', {
          403: 'Only operators and admins can change the schedules.',
          404: 'This workspace no longer exists. Reload the page.',
        }),
      });
    }
  }

  private async produce(s: ReportSchedule, day: string | null): Promise<void> {
    try {
      const report = await this.repo.produce(s, day);
      await this.router.navigate(['/reports', report.id]);
    } catch (e) {
      this.add({
        type: 'failed',
        // 409 says why: no data in those days, or the same report is being made right now.
        text: problemMessage(e, 'The report could not be made.', {
          409: problemText(e),
          400: 'This period is not over yet. Pick a day of an earlier one.',
          403: 'Only operators and admins can make a report.',
          404: 'This workspace no longer exists. Reload the page.',
        }),
      });
    }
  }
}
