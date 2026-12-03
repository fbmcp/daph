// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { DashboardTile } from '../api/generated/models';
import { DataService } from '../core/data';
import { AiChat } from './ai-chat';
import { AiTile } from './ai-tile';
import { DashboardContext } from './assist';
import { DashboardStore } from './dashboards';

/**
 * AI mode: the user's own dashboards (left) and the chat that proposes tiles for them (right).
 * It shares nothing with the classic graphs but the data service; switching modes changes neither.
 */
@Component({
  selector: 'app-ai-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AiTile, AiChat],
  template: `
    <section class="board">
      <header class="bar">
        @if (renaming()) {
          <input
            #name
            class="input title-input"
            maxlength="80"
            aria-label="Dashboard name"
            [value]="store.current()?.title ?? ''"
            (keydown.enter)="rename(name.value)"
            (keydown.escape)="renaming.set(false)"
            (blur)="rename(name.value)"
          />
        } @else {
          <h1 (dblclick)="store.current() && renaming.set(true)" title="Double-click to rename">
            {{ store.current()?.title ?? 'My dashboard' }}
          </h1>
        }
        @if (store.list().length > 1) {
          <select class="input pick" aria-label="Dashboard" [value]="store.current()?.id" (change)="open($any($event.target).value)">
            @for (d of store.list(); track d.id) {
              <option [value]="d.id">{{ d.title }}</option>
            }
          </select>
        }
        <span class="faint stamp">Numbers to {{ stamp() }}</span>
        <span class="spacer"></span>
        <button class="btn ghost small" (click)="newDashboard()">New dashboard</button>
        @if (store.current()) {
          <button class="btn ghost small" (click)="renaming.set(true)">Rename</button>
          <button class="btn ghost small danger" (click)="remove()">Delete</button>
        }
      </header>

      @if (store.error(); as e) {
        <p class="error">{{ e }}</p>
      }

      @if (store.loading()) {
        <div class="grid">
          @for (i of [1, 2, 3]; track i) {
            <div class="skeleton tile-skel"></div>
          }
        </div>
      } @else if (tiles().length === 0) {
        <div class="empty">
          <p>No tiles yet.</p>
          <p class="muted">Ask a question on the right. Keep the tiles you like with “Add to my dashboard”.</p>
        </div>
      } @else {
        <div class="grid">
          @for (t of tiles(); track t.id) {
            <app-ai-tile
              class="fade-in"
              [style.grid-column]="'span ' + span(t)"
              [tile]="t"
              [editable]="true"
              (remove)="store.removeTile(t.id)"
              (move)="store.moveTile(t.id, $event)"
              (resize)="store.resizeTile(t.id, $event)"
            />
          }
        </div>
      }
    </section>

    <app-ai-chat [dashboard]="context()" [kept]="store.tileIds()" (keep)="keep($event)" />
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 380px;
      gap: 20px;
      align-items: start;
    }
    .board {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
    }
    .bar {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    h1 {
      margin: 0;
      font-size: 20px;
      font-weight: 500;
      letter-spacing: -0.01em;
      cursor: text;
    }
    .title-input {
      font-size: 16px;
      width: 260px;
    }
    .pick {
      width: auto;
    }
    .stamp {
      font-size: 12px;
    }
    .spacer {
      flex: 1;
    }
    .danger {
      color: var(--danger);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
    }
    .tile-skel {
      height: 200px;
      border-radius: var(--r-md);
    }
    .empty {
      padding: 48px 24px;
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
      text-align: center;
    }
    .empty p {
      margin: 4px 0;
    }
    .error {
      margin: 0;
      color: var(--danger);
    }
    app-ai-chat {
      position: sticky;
      top: 84px;
      height: calc(100vh - 120px);
    }
    @media (max-width: 1100px) {
      :host {
        grid-template-columns: minmax(0, 1fr);
      }
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .grid app-ai-tile {
        grid-column: auto !important;
      }
      app-ai-chat {
        position: static;
        height: 70vh;
      }
    }
  `,
})
export class AiPage {
  /** From the route: /ai/:dashboardId. */
  readonly dashboardId = input<string>();

  protected readonly store = inject(DashboardStore);
  private readonly router = inject(Router);
  private readonly data = inject(DataService);

  protected readonly renaming = signal(false);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('name');
  protected readonly tiles = computed(() => this.store.current()?.tiles ?? []);
  protected readonly context = computed<DashboardContext | null>(() => {
    const d = this.store.current();
    return d ? { title: d.title, tiles: d.tiles.map((t) => ({ title: t.spec.title, kind: t.spec.kind })) } : null;
  });
  protected readonly stamp = computed(() => {
    this.data.version();
    return new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  });

  constructor() {
    // Renaming starts with the name selected, ready to type over.
    effect(() => this.nameInput()?.nativeElement.select());
    void this.store.load(this.dashboardId() ?? null);
    // Keep the URL on the open dashboard, so a reload or a link opens it again.
    effect(() => {
      const id = this.store.current()?.id;
      if (id && id !== this.dashboardId()) void this.router.navigate(['/ai', id], { replaceUrl: true });
    });
  }

  protected span(t: DashboardTile): number {
    return Math.min(3, Math.max(1, Number(t.width)));
  }

  protected open(id: string): void {
    this.store.select(id);
  }

  protected keep(tile: DashboardTile): void {
    void this.store.addTile(tile);
  }

  protected async rename(title: string): Promise<void> {
    if (!this.renaming()) return;
    this.renaming.set(false);
    await this.store.rename(title);
  }

  protected newDashboard(): void {
    const n = this.store.list().length + 1;
    void this.store.create(n === 1 ? 'My dashboard' : `Dashboard ${n}`);
  }

  protected async remove(): Promise<void> {
    const d = this.store.current();
    if (!d || !confirm(`Delete “${d.title}”? Its tiles go with it.`)) return;
    await this.store.remove();
    if (!this.store.current()) void this.router.navigate(['/ai'], { replaceUrl: true });
  }
}
