// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HygieneSettingsBloc } from './hygiene-settings.bloc';

/** Administration > Data retention (`/administration/hygiene`): how long each workflow's data is kept. */
@Component({
  selector: 'app-hygiene-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HygieneSettingsBloc],
  template: `
    <section class="page">
      <header class="head">
        <div>
          <h1>Data retention</h1>
          <p class="muted">Set how long the data of each workflow is kept.</p>
        </div>
      </header>

      @if (bloc.state().error; as err) {
        <div class="error-box">{{ err }}</div>
      }
      @if (bloc.state().notice; as msg) {
        <div class="notice">{{ msg }}</div>
      }

      @if (bloc.retention(); as ret) {
        <div class="panel card">
          <h2>Global defaults</h2>
          <div class="defaults mono">
            <span>Hot rows: {{ days(ret.defaults.reportRowsDays) }}</span>
            <span>Warm summaries: {{ days(ret.defaults.summariesDays) }}</span>
            <span>Run results: {{ days(ret.defaults.runResultsDays) }}</span>
          </div>

          <h3>Per-workflow overrides</h3>
          @if (ret.overrides.length) {
            <ul class="list">
              @for (o of ret.overrides; track o.workflowId) {
                <li>
                  <div>
                    <strong class="mono">{{ o.workflowId }}</strong>
                    <span class="pill mono">runs: {{ days(o.runResultsDays) }}</span>
                  </div>
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="bloc.add({ type: 'retentionReset', workflowId: o.workflowId })"
                  >
                    Reset
                  </button>
                </li>
              }
            </ul>
          } @else {
            <p class="muted">All workflows use the global retention defaults.</p>
          }

          <form
            class="form-row"
            (submit)="$event.preventDefault(); saveOverride(wfSel.value, runIn.value)"
          >
            <select #wfSel class="input" aria-label="Workflow" required>
              @for (id of bloc.workflowIds(); track id) {
                <option [value]="id">{{ id }}</option>
              }
            </select>
            <input
              #runIn
              class="input"
              type="number"
              min="1"
              max="3650"
              value="30"
              placeholder="Runs (days)"
              aria-label="Keep run results for this many days"
              required
            />
            <button type="submit" class="btn primary small" [disabled]="bloc.state().saving">
              Save override
            </button>
          </form>
        </div>
      }
    </section>
  `,
  styles: `
    .page {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .card {
      padding: var(--sp-4);
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .list {
      list-style: none;
      padding: 0;
      margin: 0;
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .list li {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: var(--sp-2) 0;
      border-bottom: 1px solid var(--line);
    }
    .form-row {
      display: flex;
      gap: var(--sp-2);
      flex-wrap: wrap;
      align-items: center;
    }
    .defaults {
      display: flex;
      gap: var(--sp-4);
      flex-wrap: wrap;
      font-size: var(--fs-sm);
    }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      margin-left: 6px;
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
      border: 1px solid var(--line);
    }
    .notice {
      padding: var(--sp-2) var(--sp-3);
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      font-size: var(--fs-sm);
    }
  `,
})
export class HygieneSettings {
  protected readonly bloc = inject(HygieneSettingsBloc);

  protected days(n: number): string {
    return n > 0 ? `${n}d` : 'forever';
  }

  protected saveOverride(wf: string, runs: string): void {
    const runResultsDays = Number(runs);
    if (!wf || !(runResultsDays > 0)) return;
    this.bloc.add({ type: 'retentionSaved', workflowId: wf, runResultsDays });
  }
}
