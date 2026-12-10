// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { DataService } from '../core/data';
import { Me } from '../core/me';
import { PRESET_META, resolveWorkspaces, WorkspaceDef } from './shared/workspace-resolver';

/**
 * Multi-workspace hub (`/workspaces`):
 * - If exactly 1 workspace exists, redirects straight into its dedicated dashboard.
 * - If 2+ workspaces exist, displays one domain-badged card per workspace.
 * - If 0 workflows exist, launches the Guided Ingestion Setup Wizard CTA.
 */
@Component({
  selector: 'app-workspace-hub',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <header class="head">
      <div>
        <h1>Workspaces</h1>
        <p class="muted sub">
          Dedicated domain dashboards preset at data ingestion. Choose a workspace to open its
          multi-dimensional console.
        </p>
      </div>
      @if (me.canChangeWorkflows()) {
        <a class="btn primary" routerLink="/settings/workflows/new">+ Set up data ingestion</a>
      }
    </header>

    @if (workflows.error()) {
      <div class="error-box">Could not load workflows from fbmcp-c.</div>
    } @else if (!workflows.hasValue()) {
      <div class="grid">
        @for (n of [1, 2, 3, 4]; track n) {
          <div class="panel card"><div class="skeleton" style="height: 140px"></div></div>
        }
      </div>
    } @else if (workspaces().length === 0) {
      <section class="panel empty">
        <h2>No data workspaces configured yet</h2>
        <p class="muted">
          Choose a dashboard preset (Monitoring, Subjects, Entities, Series, or Transactions) during
          data ingestion setup to launch a tailored multi-dimensional dashboard immediately.
        </p>
        <div class="preset-row">
          @for (p of presetList; track p.preset) {
            <a
              class="preset-card"
              routerLink="/settings/workflows/new"
              [queryParams]="{ preset: p.preset }"
            >
              <span class="badge" [style.border-color]="'var(' + p.badgeToken + ')'">
                <span class="dot" [style.background]="'var(' + p.badgeToken + ')'"></span>
                {{ p.label }}
              </span>
              <span class="muted desc">{{ p.tagline }}</span>
            </a>
          }
        </div>
      </section>
    } @else {
      <div class="grid">
        @for (ws of workspaces(); track ws.slug) {
          <a class="panel card" [routerLink]="['/w', ws.slug]">
            <div class="card-top">
              <span class="badge">
                <span class="dot" [style.background]="'var(' + meta(ws).badgeToken + ')'"></span>
                {{ meta(ws).label }}
              </span>
              @if (ws.inferred) {
                <span class="faint inferred" title="No explicit dataset.dashboard preset yet">
                  inferred
                </span>
              }
            </div>
            <h2>{{ ws.title }}</h2>
            <p class="muted tagline">{{ meta(ws).tagline }}</p>
            <div class="wf-list">
              @for (w of ws.workflows.slice(0, 5); track w.dto.id) {
                <span class="wf-chip mono">{{ w.dto.id }}</span>
              }
              @if (ws.workflows.length > 5) {
                <span class="wf-chip faint">+{{ ws.workflows.length - 5 }} more</span>
              }
            </div>
            <div class="card-foot">
              <span class="faint">
                {{ ws.workflows.length }}
                {{ ws.workflows.length === 1 ? 'workflow' : 'workflows' }}
              </span>
              <span class="open-link">Open dashboard ›</span>
            </div>
          </a>
        }
      </div>
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 20px;
    }
    .sub {
      margin: 4px 0 0;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
      gap: 14px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 10px;
      padding: 18px;
      text-decoration: none;
      transition:
        border-color var(--t-fast) var(--ease),
        transform var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    .card:hover {
      border-color: var(--line-strong);
      background: var(--hover);
      transform: translateY(-1px);
    }
    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .badge {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
      font-weight: 500;
      padding: 2px 8px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: var(--bg);
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .inferred {
      font-size: 11px;
    }
    h2 {
      font-size: 17px;
      font-weight: 600;
    }
    .tagline {
      margin: 0;
      font-size: 12.5px;
      line-height: 1.45;
    }
    .wf-list {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-top: 2px;
    }
    .wf-chip {
      font-size: 11px;
      padding: 2px 7px;
      border-radius: var(--r-sm);
      background: var(--bg);
      border: 1px solid var(--line);
    }
    .card-foot {
      margin-top: auto;
      padding-top: 10px;
      border-top: 1px solid var(--line);
      display: flex;
      justify-content: space-between;
      align-items: center;
      font-size: 12px;
    }
    .open-link {
      font-weight: 500;
      color: var(--fg);
    }
    .empty {
      padding: 28px;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .preset-row {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
      margin-top: 8px;
    }
    .preset-card {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      padding: 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--bg);
      text-decoration: none;
    }
    .preset-card:hover {
      border-color: var(--accent);
      background: var(--hover);
    }
    .desc {
      font-size: 12.5px;
      line-height: 1.4;
    }
  `,
})
export class WorkspaceHub {
  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  protected readonly me = inject(Me);

  protected readonly presetList = Object.values(PRESET_META);
  protected readonly workflows = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.data.workflows(),
  });

  protected readonly workspaces = computed(() =>
    this.workflows.hasValue() ? resolveWorkspaces(this.workflows.value()) : [],
  );

  constructor() {
    // When only one workspace is configured, open its dedicated dashboard directly.
    effect(() => {
      if (!this.workflows.hasValue()) return;
      const list = this.workspaces();
      if (list.length === 1) {
        void this.router.navigate(['/w', list[0]!.slug], { replaceUrl: true });
      }
    });
  }

  protected meta(ws: WorkspaceDef) {
    return PRESET_META[ws.preset];
  }
}
