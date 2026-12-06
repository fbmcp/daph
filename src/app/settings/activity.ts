// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, resource, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import { listActivity } from '../api/generated/functions';
import { actionLabel, pageCount } from './admin-model';
import { relativeTime } from './format';

const PAGE_SIZE = 25;
const TARGETS = [
  { id: '', label: 'Everything' },
  { id: 'dashboard', label: 'Dashboards' },
  { id: 'workflow', label: 'Workflows' },
  { id: 'agent', label: 'Agents' },
  { id: 'work', label: 'Runs' },
];

/** Who changed what in the portal: the operators' own actions, newest first. */
@Component({
  selector: 'app-activity-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intro">
      <h2>Activity</h2>
      <p class="muted">
        Every change made in the portal, by whom and when. Agents keep their own signed trail under
        Audit trail.
      </p>
    </div>
    <div class="filters seg" role="group" aria-label="Filter by what changed">
      @for (t of targets; track t.id) {
        <button [class.on]="target() === t.id" (click)="setTarget(t.id)">{{ t.label }}</button>
      }
    </div>
    <section class="panel">
      @if (list.error()) {
        <div class="error-box" style="margin: 16px">The activity could not be loaded.</div>
      } @else if (list.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What</th>
              <th>On</th>
            </tr>
          </thead>
          <tbody>
            @for (a of list.value().items; track a.id) {
              <tr>
                <td class="mono faint" [title]="a.time">{{ ago(a.time) }}</td>
                <td class="mono">{{ a.userName }}</td>
                <td>{{ label(a.action) }}</td>
                <td>
                  <span class="faint">{{ a.targetType }}</span>
                  <span class="mono"> {{ a.targetId }}</span>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4" class="muted">Nothing yet.</td>
              </tr>
            }
          </tbody>
        </table>
        <div class="pager">
          <span class="faint">{{ list.value().total }} changes</span>
          <span class="spacer"></span>
          <button class="btn small" [disabled]="page() <= 1" (click)="page.set(page() - 1)">
            Newer
          </button>
          <span class="faint">{{ page() }} / {{ pages() }}</span>
          <button class="btn small" [disabled]="page() >= pages()" (click)="page.set(page() + 1)">
            Older
          </button>
        </div>
      } @else {
        <div style="padding: 16px"><div class="skeleton" style="height: 200px"></div></div>
      }
    </section>
  `,
  styles: `
    .intro {
      margin-bottom: 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .filters {
      margin-bottom: 12px;
    }
    .pager {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      border-top: 1px solid var(--line);
    }
    .spacer {
      flex: 1;
    }
  `,
})
export class ActivitySettings {
  private readonly api = inject(Api);
  protected readonly targets = TARGETS;
  protected readonly ago = relativeTime;
  protected readonly label = actionLabel;
  protected readonly target = signal('');
  protected readonly page = signal(1);

  protected readonly list = resource({
    params: () => ({ target: this.target(), page: this.page() }),
    loader: ({ params }) =>
      this.api.invoke(listActivity, {
        TargetType: params.target || undefined,
        Page: params.page,
        PageSize: PAGE_SIZE,
      }),
  });

  protected pages(): number {
    return this.list.hasValue() ? pageCount(this.list.value().total, PAGE_SIZE) : 1;
  }

  protected setTarget(id: string): void {
    this.target.set(id);
    this.page.set(1);
  }
}
