// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import { Api } from '../api/generated/api';
import { listDashboardShares } from '../api/generated/functions';
import { DashboardDto } from '../api/generated/models';
import { AuthApi } from '../auth-api/auth-api';
import { listUsers } from '../auth-api/generated/functions';
import { DashboardStore } from './dashboard-store';

interface Row {
  userId: string;
  name: string;
  access: 'view' | 'edit';
}

/**
 * Who a dashboard is shared with (docs/features/dashboards.md, "Sharing"): named users who may view or edit it, and
 * "everyone can view". Only the owner opens it. The people to pick from are those who have signed in to the portal.
 */
@Component({
  selector: 'app-share-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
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
        <input type="checkbox" [checked]="everyone()" (change)="everyone.set(!everyone())" />
        <span>Everyone who signs in can view it</span>
      </label>

      <div class="add">
        <input
          class="input"
          type="search"
          placeholder="Add a person by name…"
          aria-label="Find a person to share with"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
        @if (query().trim()) {
          <ul class="found" role="listbox" aria-label="People found">
            @for (u of candidates(); track u.userId) {
              <li>
                <button type="button" (click)="add(u)">
                  <span>{{ u.name }}</span>
                  <span class="faint">add</span>
                </button>
              </li>
            } @empty {
              <li class="faint none">
                {{
                  users.isLoading()
                    ? 'Searching…'
                    : 'No one signed in matches. People appear here after they first open the portal.'
                }}
              </li>
            }
          </ul>
        }
      </div>

      @if (loadError()) {
        <div class="error-box">The people could not be loaded.</div>
      } @else if (loading()) {
        <div class="skeleton" style="height: 60px"></div>
      } @else {
        <ul class="rows" aria-label="Shared with">
          @for (r of rows(); track r.userId) {
            <li>
              <span class="who">{{ r.name }}</span>
              <select
                class="input small"
                [attr.aria-label]="'Access for ' + r.name"
                (change)="setAccess(r.userId, $any($event.target).value)"
              >
                <option value="view" [selected]="r.access === 'view'">can view</option>
                <option value="edit" [selected]="r.access === 'edit'">can edit</option>
              </select>
              <button
                type="button"
                class="btn ghost small"
                [attr.aria-label]="'Stop sharing with ' + r.name"
                (click)="remove(r.userId)"
              >
                Remove
              </button>
            </li>
          } @empty {
            <li class="faint none">Not shared with anyone by name.</li>
          }
        </ul>
      }

      @if (error()) {
        <div class="error-box">{{ error() }}</div>
      }
      <div class="actions">
        <button class="btn ghost small" (click)="closed.emit()">Cancel</button>
        <button class="btn primary small" [disabled]="saving() || loading()" (click)="save()">
          {{ saving() ? 'Saving…' : 'Save' }}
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
      font-size: 17px;
      font-weight: 500;
    }
    p {
      margin: 0;
      font-size: 13px;
    }
    .everyone {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: 13px;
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
      font-size: 13px;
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
      font-size: 13px;
    }
    .who {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .none {
      padding: 8px 12px;
      font-size: 12.5px;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
})
export class ShareDialog {
  readonly dashboard = input.required<DashboardDto>();
  readonly closed = output<void>();

  private readonly api = inject(Api);
  private readonly auth = inject(AuthApi);
  private readonly store = inject(DashboardStore);

  protected readonly everyone = signal(false);
  protected readonly query = signal('');
  protected readonly rows = signal<Row[]>([]);
  protected readonly saving = signal(false);
  protected readonly error = signal<string | null>(null);

  protected readonly current = resource({
    params: () => this.dashboard().id,
    loader: async ({ params }) => {
      const shares = await this.api.invoke(listDashboardShares, { dashboardId: params });
      this.everyone.set(this.dashboard().visibility === 'everyone');
      this.rows.set(
        shares.map((s) => ({
          userId: s.userId,
          name: s.name ?? s.userId,
          access: s.access === 'edit' ? 'edit' : 'view',
        })),
      );
      return true;
    },
  });
  protected readonly loading = computed(() => this.current.isLoading());
  protected readonly loadError = computed(() => !!this.current.error());

  protected readonly users = resource({
    params: () => this.query().trim() || undefined,
    loader: ({ params }) => this.auth.invoke(listUsers, { q: params }),
  });
  /** People who match and are not in the list yet. */
  protected readonly candidates = computed(() => {
    const taken = new Set(this.rows().map((r) => r.userId));
    return (this.users.hasValue() ? this.users.value() : []).filter((u) => !taken.has(u.userId));
  });

  protected add(u: { userId: string; name: string }): void {
    this.rows.update((r) => [...r, { userId: u.userId, name: u.name, access: 'view' }]);
    this.query.set('');
  }

  protected remove(userId: string): void {
    this.rows.update((r) => r.filter((x) => x.userId !== userId));
  }

  protected setAccess(userId: string, access: string): void {
    this.rows.update((r) =>
      r.map((x) =>
        x.userId === userId ? { ...x, access: access === 'edit' ? 'edit' : 'view' } : x,
      ),
    );
  }

  protected async save(): Promise<void> {
    this.saving.set(true);
    this.error.set(null);
    const ok =
      (await this.store.setShares(
        this.rows().map((r) => ({ userId: r.userId, access: r.access })),
      )) && (await this.store.setVisibility(this.everyone() ? 'everyone' : 'private'));
    this.saving.set(false);
    if (ok) this.closed.emit();
    else this.error.set(this.store.error() ?? 'It could not be saved.');
  }
}
