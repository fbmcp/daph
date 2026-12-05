// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  inject,
  output,
  resource,
  signal,
} from '@angular/core';
import { DataService } from '../core/data';
import { DashboardStore } from './dashboard-store';
import { newTileId, Template, templates } from './spec';

/**
 * "New dashboard": start empty, or from tiles made for the user's workflows (docs/features/dashboards.md).
 */
@Component({
  selector: 'app-template-chooser',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="scrim fade-in" (click)="closed.emit()"></div>
    <div class="chooser fade-in" role="dialog" aria-modal="true" aria-label="New dashboard">
      <h2>New dashboard</h2>
      <p class="muted">
        Start empty, or from tiles made for your workflows. You can change every tile later.
      </p>
      @if (choices.isLoading()) {
        <div class="skeleton choice-skel"></div>
      } @else {
        <div class="choices">
          @for (c of choices.value() ?? blank; track c.id) {
            <button class="choice" [disabled]="creating()" (click)="create(c)">
              <b>{{ c.title }}</b>
              <span class="muted">{{ c.description }}</span>
              <span class="faint">{{
                c.tiles.length === 1 ? '1 tile' : c.tiles.length + ' tiles'
              }}</span>
            </button>
          }
        </div>
      }
      <div class="chooser-actions">
        <button class="btn ghost small" (click)="closed.emit()">Cancel</button>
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
    .chooser {
      position: fixed;
      z-index: 51;
      top: 10vh;
      left: 0;
      right: 0;
      margin-inline: auto;
      width: min(720px, 94vw);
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
    .chooser h2 {
      margin: 0;
      font-size: 17px;
      font-weight: 500;
    }
    .chooser p {
      margin: 0;
      font-size: 13px;
    }
    .choices {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
      gap: 10px;
    }
    .choice {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 4px;
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      color: inherit;
      font: inherit;
      font-size: 13px;
      text-align: left;
      cursor: pointer;
    }
    .choice:hover:not(:disabled) {
      border-color: var(--line-strong);
    }
    .choice b {
      font-weight: 500;
    }
    .choice-skel {
      height: 120px;
    }
    .chooser-actions {
      display: flex;
      justify-content: flex-end;
    }
  `,
})
export class TemplateChooser {
  readonly closed = output<void>();

  private readonly store = inject(DashboardStore);
  private readonly data = inject(DataService);
  protected readonly creating = signal(false);
  protected readonly blank = templates([], []);
  /** The templates, made from the workflows and their rules. */
  protected readonly choices = resource({
    loader: async () => {
      const wfs = (await this.data.workflows()).map((w) => w.id).sort();
      const rules = await this.data.rules().catch(() => []);
      return templates(wfs, rules);
    },
  });

  /** Makes a dashboard from a template, with its own tile ids. */
  protected async create(t: Template): Promise<void> {
    if (this.creating()) return;
    this.creating.set(true);
    const n = this.store.list().length + 1;
    const title = t.id === 'blank' ? (n === 1 ? 'My dashboard' : `Dashboard ${n}`) : t.title;
    const tiles = t.tiles.map((x) => ({ id: newTileId(), spec: x.spec, width: x.width }));
    const d = await this.store.create(title, tiles);
    this.creating.set(false);
    if (d) this.closed.emit();
  }
}
