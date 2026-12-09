// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { listWorkflows } from '../api/generated/functions';
import { DataService } from '../core/data';
import { datasetOf } from '../core/dataset';
import { Me } from '../core/me';
import { UploadDialog } from '../ui/upload-dialog';
import { inferPreset, PRESET_META } from '../workspaces/shared/workspace-resolver';
import { relativeTime } from './format';

@Component({
  selector: 'app-workflows-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, UploadDialog],
  template: `
    <div class="intro">
      <div>
        <h2>Workflows</h2>
        <p class="muted">
          The workflow configs agents run. A change is stored as a new revision; agents pick it up
          on their next sync.
        </p>
      </div>
      <div class="head-actions">
        @if (me.canChangeWorkflows()) {
          <a class="btn primary small" routerLink="/settings/workflows/new">+ Set up data ingestion</a>
        }
        @if (canUpload()) {
          <button type="button" class="btn small" (click)="uploadDlg.open()">Upload data</button>
        }
      </div>
    </div>
    <app-upload-dialog
      #uploadDlg
      [workflows]="list.value()?.items ?? []"
      [status]="uploadStatus.value() ?? null"
    />
    <section class="panel">
      @if (list.error()) {
        <div class="error-box" style="margin: 16px">The workflows could not be loaded.</div>
      } @else if (list.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>Workflow</th>
              <th>Workspace · Preset</th>
              <th>Description</th>
              <th>Revision</th>
              <th>Updated</th>
            </tr>
          </thead>
          <tbody>
            @for (w of list.value().items; track w.id) {
              <tr class="clickable" [routerLink]="[w.id]" tabindex="0" (keydown.enter)="open(w.id)">
                <td class="mono">{{ w.id }}</td>
                <td>
                  <span class="preset-tag">{{ presetLabel(w) }}</span>
                  @if (workspaceName(w); as grp) {
                    <span class="faint"> · {{ grp }}</span>
                  }
                </td>
                <td class="mono muted">{{ w.description ?? '' }}</td>
                <td class="mono">{{ w.latestRevision }}</td>
                <td class="mono faint">{{ ago(w.updatedAt) }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="muted">
                  No workflows yet. Use
                  <a routerLink="/settings/workflows/new">Set up data ingestion</a> to configure a
                  dashboard preset and ingest your first dataset.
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
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }
    .intro h2 {
      margin: 0;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .head-actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .preset-tag {
      font-size: 11.5px;
      font-weight: 500;
      padding: 1px 7px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: var(--bg);
    }
  `,
})
export class WorkflowsSettings {
  private readonly api = inject(Api);
  private readonly data = inject(DataService);
  protected readonly me = inject(Me);
  private readonly router = inject(Router);
  protected readonly uploadStatus = resource({ loader: () => this.data.portalUploadStatus() });
  protected readonly list = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.api.invoke(listWorkflows, { PageSize: 500 }),
  });
  protected readonly canUpload = computed(
    () =>
      this.me.canChangeWorkflows() &&
      !!this.uploadStatus.value()?.available &&
      (this.list.value()?.items.length ?? 0) > 0,
  );
  protected readonly ago = relativeTime;

  protected open(id: string): void {
    void this.router.navigate(['/settings/workflows', id]);
  }

  protected presetLabel(w: { id: string; dataset?: unknown }): string {
    const d = datasetOf(w as never);
    return PRESET_META[inferPreset(d, w.id)].label;
  }

  protected workspaceName(w: { dataset?: unknown }): string | undefined {
    const d = datasetOf(w as never);
    return d.dashboard?.title ?? d.group;
  }
}
