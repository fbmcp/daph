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
import { ownHousesPortal, PORTAL_CONFIG } from '../core/config';
import { cap, WORDS } from '../core/words';

@Component({
  selector: 'app-workflows-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkflowsBloc],
  imports: [RouterLink, UploadDialog],
  template: `
    <div class="intro">
      <div>
        <h2>{{ cap(words.workflows) }}</h2>
        <p class="muted">
          What is read, from where and how often. A change is stored as a new revision, and is used
          from the next {{ words.run }} on.
        </p>
      </div>
      <div class="head-actions">
        @if (me.canChangeWorkflows()) {
          <a class="btn primary small" routerLink="/settings/workflows/new"
            >+ {{ words.addSource }}</a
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
        <div class="error-box" style="margin: 16px">
          These could not be loaded. Try again later.
        </div>
      } @else if (list.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>{{ cap(words.workflow) }}</th>
              <th>{{ cap(words.workspace) }}</th>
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
                  @if (ownHouses) {
                    {{ workspaceName(w) ?? '' }}
                  } @else {
                    <span class="preset-tag">{{ presetLabel(w) }}</span>
                    @if (workspaceName(w); as grp) {
                      <span class="faint"> · {{ grp }}</span>
                    }
                  }
                  @if (w.source) {
                    <span class="faint"> · reads {{ sourceText(w.source) }}</span>
                  }
                </td>
                <td class="mono muted">{{ w.description ?? '' }}</td>
                <td class="mono">{{ w.latestRevision }}</td>
                <td class="mono faint">{{ ago(w.updatedAt) }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="muted">
                  No {{ words.workflows }} yet. Start with
                  <a routerLink="/settings/workflows/new">{{ words.addSource }}</a>.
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
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  /** The data there is all of one kind: only the city tells them apart. */
  protected readonly ownHouses = ownHousesPortal(inject(PORTAL_CONFIG));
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

  /** What a source workflow reads. A plug is a program on the agent that fetches one website's data. */
  protected sourceText(kind: string): string {
    return kind === 'api' ? 'an API' : kind === 'plug' ? 'a website' : 'a database';
  }
}
