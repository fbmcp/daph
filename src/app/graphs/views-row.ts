// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import type { DashboardTile, TileSpec } from '../api/generated/models';
import {
  moveView,
  removeView,
  renameView,
  ViewsEdit,
  viewTile,
  WorkflowViews,
} from '../core/workflow-views';
import { Me } from '../core/me';
import { Pin } from '../dashboards/pin';
import { TileCard } from '../dashboards/tile';
import { defaultWidth } from '../dashboards/tile-data';

/**
 * A workflow's views (docs/features/graphs.md): the charts its owners saved in the config (`dataset.views`), drawn
 * over Explore's range. Each can be pinned to a dashboard; operators can rename, move and remove them, and each change
 * stores a new revision of the config.
 */
@Component({
  selector: 'app-views-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TileCard, Pin],
  template: `
    <section class="panel fade-in wrap" aria-label="Views">
      <div class="panel-head">
        <h2>Views</h2>
        <span class="faint hint">Charts saved in this workflow's config</span>
        @if (message(); as m) {
          <span class="msg" role="status" [class.err]="m.error">{{ m.text }}</span>
        }
      </div>
      <div class="grid">
        @for (t of tiles(); track t.id; let i = $index; let first = $first; let last = $last) {
          <div class="view" [style.grid-column]="'span ' + t.width">
            <app-tile [tile]="t" [height]="180" [askable]="false" />
            <div class="tools">
              @if (renaming() === i) {
                <input
                  class="input small"
                  aria-label="View title"
                  maxlength="80"
                  [value]="t.spec.title"
                  (keydown.enter)="rename(i, $any($event.target).value)"
                  (keydown.escape)="renaming.set(null)"
                />
                <button class="btn small" (click)="renaming.set(null)">Cancel</button>
              } @else {
                <app-pin [options]="[{ label: t.spec.title, spec: pinSpec(i) }]" />
                @if (me.canChangeWorkflows()) {
                  <button class="btn ghost small" [disabled]="busy()" (click)="renaming.set(i)">
                    Rename
                  </button>
                  <button
                    class="btn ghost small"
                    aria-label="Move left"
                    title="Move left"
                    [disabled]="busy() || first"
                    (click)="change(moveView(i, -1))"
                  >
                    ←
                  </button>
                  <button
                    class="btn ghost small"
                    aria-label="Move right"
                    title="Move right"
                    [disabled]="busy() || last"
                    (click)="change(moveView(i, 1))"
                  >
                    →
                  </button>
                  @if (confirming() === i) {
                    <button class="btn danger small" (click)="change(removeView(i))">
                      Remove from workflow
                    </button>
                    <button class="btn ghost small" (click)="confirming.set(null)">Keep</button>
                  } @else {
                    <button class="btn ghost small" [disabled]="busy()" (click)="confirming.set(i)">
                      Remove
                    </button>
                  }
                }
              }
            </div>
          </div>
        }
      </div>
    </section>
  `,
  styles: `
    .wrap {
      margin-top: 16px;
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      gap: 12px;
      padding: 14px 16px 16px;
    }
    .view {
      display: flex;
      flex-direction: column;
      gap: 6px;
      min-width: 0;
    }
    .tools {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      align-items: center;
    }
    .msg {
      margin-left: auto;
      font-size: 12px;
      color: var(--fg-2);
    }
    .msg.err {
      color: var(--danger);
    }
    @media (max-width: 760px) {
      .view {
        grid-column: 1 / -1 !important;
      }
    }
  `,
})
export class ViewsRow {
  readonly workflow = input.required<string>();
  readonly views = input.required<readonly TileSpec[]>();
  /** Explore's range in epoch seconds; null reads every row (records) or the kind's default. */
  readonly range = input<{ from: number; to: number } | null>(null);

  private readonly store = inject(WorkflowViews);
  /** Operators and admins may rename, move and remove; everyone may pin. */
  protected readonly me = inject(Me);
  protected readonly busy = signal(false);
  protected readonly renaming = signal<number | null>(null);
  protected readonly confirming = signal<number | null>(null);
  protected readonly message = signal<{ text: string; error: boolean } | null>(null);
  protected readonly moveView = moveView;
  protected readonly removeView = removeView;

  protected readonly tiles = computed<DashboardTile[]>(() =>
    this.views().map((v, i) => {
      const spec = viewTile(v, this.workflow(), this.range());
      return { id: `view-${i}`, spec, width: defaultWidth(spec) };
    }),
  );

  /** A pinned view keeps its workflow and follows the dashboard's range. */
  protected pinSpec(i: number): TileSpec {
    const v = this.views()[i];
    const spec: TileSpec = { ...v, workflow: this.workflow() };
    if (!spec.kind.startsWith('measure')) spec.range = 'last_7d';
    return spec;
  }

  protected rename(i: number, title: string): void {
    this.renaming.set(null);
    void this.change(renameView(i, title));
  }

  protected async change(edit: ViewsEdit): Promise<void> {
    this.confirming.set(null);
    this.busy.set(true);
    this.message.set(null);
    try {
      const revision = await this.store.change(this.workflow(), edit);
      this.message.set({ text: `Saved as revision ${revision}.`, error: false });
    } catch (e) {
      this.message.set({ text: (e as Error).message, error: true });
    } finally {
      this.busy.set(false);
    }
  }
}
