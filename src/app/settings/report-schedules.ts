// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Me } from '../core/me';
import type { ReportSchedule } from '../data/models/reports';
import { CADENCES } from '../reports/automatic';
import { ReportSchedulesBloc, scheduleKey } from './report-schedules.bloc';
import { WORDS } from '../core/words';

/** Which reports are made by themselves, for each workspace: how often, and with or without an AI summary. */
@Component({
  selector: 'app-report-schedules',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReportSchedulesBloc],
  imports: [RouterLink],
  template: `
    <div class="intro">
      <h2>Automatic reports</h2>
      <p class="muted">
        These reports are made by themselves from the data that arrives, and everyone can read them
        on the <a routerLink="/reports">Reports</a> page. The numbers, charts and sentences are
        always calculated. When AI mode is on, a short AI summary is added on top. It is written
        from the report's own text, so with a cloud model that text goes to the model's provider.
      </p>
    </div>
    @if (!canChange()) {
      <p class="muted">Only operators and admins can change these.</p>
    }
    @if (bloc.state().message; as m) {
      <div [class]="m.kind === 'ok' ? 'muted' : 'error-box'" role="status">{{ m.text }}</div>
    }
    @if (bloc.stored.error()) {
      <div class="error-box">The schedules could not be loaded.</div>
    } @else if (!bloc.state().list) {
      <div class="skeleton" style="height: 180px"></div>
    } @else {
      @for (w of bloc.workspaces(); track w.key) {
        <section class="panel">
          <div class="panel-head">
            <h3>{{ w.workspace }}</h3>
            <span class="muted">{{
              w.newestData ? 'Newest data: ' + w.newestData.slice(0, 10) : 'No data yet'
            }}</span>
          </div>
          <table class="table">
            <thead>
              <tr>
                <th>Report</th>
                <th>AI summary</th>
                <th>Make one now</th>
              </tr>
            </thead>
            <tbody>
              @for (s of w.schedules; track s.cadence) {
                @let saving = bloc.state().busy === key(s);
                <tr>
                  <td>
                    <label class="toggle" [title]="hint(s)">
                      <input
                        type="checkbox"
                        [checked]="s.enabled"
                        [disabled]="!canChange() || !!bloc.state().busy"
                        (change)="change(s, { enabled: $any($event.target).checked })"
                      />
                      {{ label(s) }}
                    </label>
                    <span class="faint hint">{{ hint(s) }}</span>
                  </td>
                  <td>
                    <select
                      class="input"
                      [attr.aria-label]="'AI summary of the ' + s.cadence + ' report'"
                      [value]="s.useAi ? 'auto' : 'never'"
                      [disabled]="!canChange() || !!bloc.state().busy"
                      (change)="change(s, { useAi: $any($event.target).value === 'auto' })"
                    >
                      <option value="auto">When AI is available</option>
                      <option value="never">Never</option>
                    </select>
                  </td>
                  <td>
                    <span class="produce">
                      <input
                        #day
                        class="input mono"
                        type="date"
                        [attr.aria-label]="'A day of the ' + s.cadence + ' period (UTC)'"
                        title="Any day of the period. Empty: the last period with data"
                        [disabled]="!canChange() || !!bloc.state().busy"
                      />
                      <button
                        type="button"
                        class="btn small"
                        [disabled]="!canChange() || !!bloc.state().busy || !w.newestData"
                        (click)="produce(s, day.value)"
                      >
                        {{ saving ? 'Working…' : 'Make it' }}
                      </button>
                    </span>
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      } @empty {
        <p class="faint">No {{ words.workspace }} has automatic reports yet.</p>
      }
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 16px;
    }
    .intro p {
      margin: 4px 0 0;
      max-width: 75ch;
    }
    .panel {
      overflow-x: auto;
    }
    .panel-head {
      display: flex;
      align-items: baseline;
      gap: 12px;
      flex-wrap: wrap;
    }
    h3 {
      margin: 0;
      font-size: var(--fs-md);
    }
    .toggle {
      display: flex;
      align-items: center;
      gap: 8px;
      font-weight: var(--fw-medium);
    }
    .hint {
      display: block;
      font-size: var(--fs-xs);
      margin: 2px 0 0 24px;
    }
    .produce {
      display: flex;
      gap: 8px;
      align-items: center;
    }
  `,
})
export class ReportSchedulesSettings {
  protected readonly words = inject(WORDS);
  protected readonly bloc = inject(ReportSchedulesBloc);
  protected readonly canChange = inject(Me).canChangeWorkflows;
  protected readonly key = scheduleKey;

  protected label(s: ReportSchedule): string {
    return CADENCES.find((c) => c.id === s.cadence)?.label ?? s.cadence;
  }

  protected hint(s: ReportSchedule): string {
    return CADENCES.find((c) => c.id === s.cadence)?.hint ?? '';
  }

  protected change(
    schedule: ReportSchedule,
    change: Partial<Pick<ReportSchedule, 'enabled' | 'useAi'>>,
  ): void {
    this.bloc.add({ type: 'changed', schedule, change });
  }

  protected produce(schedule: ReportSchedule, day: string): void {
    this.bloc.add({ type: 'produceRequested', schedule, day: day || null });
  }
}
