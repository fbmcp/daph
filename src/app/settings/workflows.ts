// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, resource } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { listWorkflows } from '../api/generated/functions';
import { relativeTime } from './format';

@Component({
  selector: 'app-workflows-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div class="intro">
      <h2>Workflows</h2>
      <p class="muted">
        The workflow configs agents run. A change is stored as a new revision; agents pick it up on
        their next sync.
      </p>
    </div>
    <section class="panel">
      @if (list.error()) {
        <div class="error-box" style="margin: 16px">The workflows could not be loaded.</div>
      } @else if (list.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>Workflow</th>
              <th>Description</th>
              <th>Revision</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            @for (w of list.value().items; track w.id) {
              <tr class="clickable" [routerLink]="[w.id]" tabindex="0" (keydown.enter)="open(w.id)">
                <td class="mono">{{ w.id }}</td>
                <td class="mono muted">{{ w.description ?? '' }}</td>
                <td class="mono">{{ w.latestRevision }}</td>
                <td class="mono faint">{{ ago(w.updatedAt) }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="4" class="muted">
                  No workflows yet. An operator adds one in the
                  <a routerLink="/settings/sandbox">Sandbox</a> (Save as workflow…); agents run it
                  once their instance lists its id.
                </td>
              </tr>
            }
          </tbody>
        </table>
      } @else {
        <div style="padding: 16px"><div class="skeleton" style="height: 120px"></div></div>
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
  `,
})
export class WorkflowsSettings {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly list = resource({
    loader: () => this.api.invoke(listWorkflows, { PageSize: 500 }),
  });
  protected readonly ago = relativeTime;

  protected open(id: string): void {
    void this.router.navigate(['/settings/workflows', id]);
  }
}
