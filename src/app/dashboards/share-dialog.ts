// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  OnChanges,
  output,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import type { DashboardDto } from '../data/dashboard-types';
import { ShareBloc } from './share-dialog.bloc';

/**
 * Who a dashboard is shared with: named users who may view or edit it, and
 * "everyone can view". Only the owner opens it. The people to pick from are those who have signed in to the portal.
 */
@Component({
  selector: 'app-share-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ShareBloc],
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="scrim fade-in" (click)="closed.emit()"></div>
    <div class="dialog fade-in" role="dialog" aria-modal="true" aria-label="Share dashboard">
      <h2>Share “{{ dashboard().title }}”</h2>
      <p class="muted">
        People you add see this dashboard and read its tiles with their own access. With
        <b>can edit</b> they also change its title, tiles and filters. Only you share or delete it.
      </p>

      <label class="everyone">
        <input
          type="checkbox"
          [checked]="bloc.state().everyone"
          (change)="bloc.add({ type: 'everyoneSet', everyone: !bloc.state().everyone })"
        />
        <span>Everyone who signs in can view it</span>
      </label>

      <div class="add">
        <input
          class="input"
          type="search"
          placeholder="Add a person by name…"
          aria-label="Find a person to share with"
          [value]="bloc.state().query"
          (input)="bloc.add({ type: 'queryTyped', query: $any($event.target).value })"
        />
        @if (bloc.state().query.trim()) {
          <ul class="found" role="listbox" aria-label="People found">
            @for (u of bloc.candidates(); track u.userId) {
              <li>
                <button
                  type="button"
                  (click)="bloc.add({ type: 'personAdded', userId: u.userId, name: u.name })"
                >
                  <span>{{ u.name }}</span>
                  <span class="faint">add</span>
                </button>
              </li>
            } @empty {
              <li class="faint none">
                {{
                  bloc.searching()
                    ? 'Searching…'
                    : 'No one signed in matches. People appear here after they first open the portal.'
                }}
              </li>
            }
          </ul>
        }
      </div>

      @if (bloc.loadError()) {
        <div class="error-box">The people could not be loaded.</div>
      } @else if (bloc.loading()) {
        <div class="skeleton" style="height: 60px"></div>
      } @else {
        <ul class="rows" aria-label="Shared with">
          @for (r of bloc.state().rows; track r.userId) {
            <li>
              <span class="who">{{ r.name }}</span>
              <select
                class="input small"
                [attr.aria-label]="'Access for ' + r.name"
                (change)="
                  bloc.add({
                    type: 'accessSet',
                    userId: r.userId,
                    access: $any($event.target).value,
                  })
                "
              >
                <option value="view" [selected]="r.access === 'view'">can view</option>
                <option value="edit" [selected]="r.access === 'edit'">can edit</option>
              </select>
              <button
                type="button"
                class="btn ghost small"
                [attr.aria-label]="'Stop sharing with ' + r.name"
                (click)="bloc.add({ type: 'personRemoved', userId: r.userId })"
              >
                Remove
              </button>
            </li>
          } @empty {
            <li class="faint none">Not shared with anyone by name.</li>
          }
        </ul>
      }

      @if (bloc.state().error) {
        <div class="error-box">{{ bloc.state().error }}</div>
      }
      <div class="actions">
        <button class="btn ghost small" (click)="closed.emit()">Cancel</button>
        <button
          class="btn primary small"
          [disabled]="bloc.state().saving || bloc.loading()"
          (click)="bloc.add({ type: 'savePressed' })"
        >
          {{ bloc.state().saving ? 'Saving…' : 'Save' }}
        </button>
      </div>
    </div>
  `,
  styles: `
    .scrim {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: rgb(0 0 0 / 0.28);
      backdrop-filter: blur(2px);
    }
    .dialog {
      position: fixed;
      z-index: 51;
      top: 10vh;
      left: 0;
      right: 0;
      margin-inline: auto;
      width: min(520px, 94vw);
      max-height: 80vh;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 12px;
      padding: 20px;
      border-radius: 16px;
      background: var(--bg);
      box-shadow: var(--shadow-pop);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-lg);
      font-weight: var(--fw-medium);
    }
    p {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .everyone {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: var(--fs-sm);
    }
    .add {
      position: relative;
    }
    .add .input {
      width: 100%;
      box-sizing: border-box;
    }
    ul {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .found {
      margin-top: 4px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      max-height: 180px;
      overflow-y: auto;
    }
    .found button {
      display: flex;
      justify-content: space-between;
      width: 100%;
      padding: 8px 12px;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .found button:hover {
      background: var(--hover);
    }
    .rows li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
      gap: 8px;
      padding: 6px 0;
      border-bottom: 1px solid var(--line);
      font-size: var(--fs-sm);
    }
    .who {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .none {
      padding: 8px 12px;
      font-size: var(--fs-sm);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
})
export class ShareDialog implements OnChanges {
  protected readonly bloc = inject(ShareBloc);

  readonly dashboard = input.required<DashboardDto>();
  readonly closed = output<void>();

  constructor() {
    this.bloc.saved.pipe(takeUntilDestroyed()).subscribe(() => this.closed.emit());
  }

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', dashboard: this.dashboard() });
  }
}
