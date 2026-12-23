// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { datasetOf } from '../core/dataset';
import { Me } from '../core/me';
import { UploadDialog } from '../upload/upload-dialog';
import { inferPreset, PRESET_META } from '../workspaces/shared/workspace-resolver';
import { relativeTime } from './format';
import { WorkflowsBloc } from './workflows.bloc';

@Component({
  selector: 'app-workflows-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkflowsBloc],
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
          <a class="btn primary small" routerLink="/settings/workflows/new"
            >+ Set up data ingestion</a
          >
        }
        @if (canUpload()) {
          <button type="button" class="btn small" (click)="uploadDlg.open()">Upload data</button>
        }
      </div>
    </div>
    <app-upload-dialog
      #uploadDlg
      [workflows]="list.value() ?? []"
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
            @for (w of list.value(); track w.id) {
              <tr class="clickable" [routerLink]="[w.id]" tabindex="0" (keydown.enter)="open(w.id)">
                <td class="mono">{{ w.id }}</td>
                <td>
                  <span class="preset-tag">{{ presetLabel(w) }}</span>
                  @if (workspaceName(w); as grp) {
                    <span class="faint"> · {{ grp }}</span>
                  }
                  @if (w.source) {
                    <span class="faint">
                      · reads {{ w.source === 'api' ? 'an API' : 'a database' }}</span
                    >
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
      font-size: var(--fs-xs);
      font-weight: var(--fw-medium);
      padding: 1px 7px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line-strong);
      background: var(--bg);
    }
  `,
})
export class WorkflowsSettings {
  private readonly bloc = inject(WorkflowsBloc);
  protected readonly me = inject(Me);
  protected readonly uploadStatus = this.bloc.uploadStatus;
  protected readonly list = this.bloc.list;
  protected readonly canUpload = computed(
    () =>
      this.me.canChangeWorkflows() &&
      !!this.uploadStatus.value()?.available &&
      (this.list.value()?.length ?? 0) > 0,
  );
  protected readonly ago = relativeTime;

  protected open(id: string): void {
    this.bloc.add({ type: 'opened', id });
  }

  protected presetLabel(w: { id: string; dataset?: unknown }): string {
    const d = datasetOf(w as never);
    return PRESET_META[inferPreset(d, w.id)].label;
  }

  protected workspaceName(w: { dataset?: unknown }): string | undefined {
    return datasetOf(w as never).dashboard?.title;
  }
}
