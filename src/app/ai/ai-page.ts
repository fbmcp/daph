// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { CdkDrag, CdkDragDrop, CdkDragPlaceholder, CdkDropList } from '@angular/cdk/drag-drop';
import { CdkMenu, CdkMenuItem, CdkMenuTrigger } from '@angular/cdk/menu';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { DashboardTile } from '../api/generated/models';
import { DataService } from '../core/data';
import { AiChat, KeepEvent } from './ai-chat';
import { AiTile } from './ai-tile';
import { DashboardContext } from './assist';
import { DashboardStore } from './dashboards';
import { describeSpec, GRID_COLUMNS, GRID_GAP, ROW_PX } from './tile-data';

/** The rows an empty place spans: about as tall as a chart tile (220 px and the gap below it). */
const SLOT_SPAN = Math.ceil((220 + GRID_GAP) / ROW_PX);

const CHAT_WIDTH = { min: 320, max: 640, initial: 400 };
const PREFS = 'daph.ai.layout';

/**
 * AI mode: the user's own dashboards (left) and the chat that proposes tiles for them (right).
 * It shares nothing with the classic graphs but the data service; switching modes changes neither.
 */
@Component({
  selector: 'app-ai-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AiTile,
    AiChat,
    CdkDropList,
    CdkDrag,
    CdkDragPlaceholder,
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
  ],
  host: {
    '[class.collapsed]': 'collapsed()',
    '[style.--chat-w.px]': 'chatWidth()',
    '(document:keydown)': 'key($event)',
  },
  template: `
    <section class="board">
      <header class="bar">
        <div class="name">
          <span class="crumb faint">
            AI dashboards
            @if (store.list().length > 1) {
              <span aria-hidden="true">/</span>
              <button class="switch" [cdkMenuTriggerFor]="pick" aria-label="Open another dashboard">
                {{ store.list().length }} dashboards
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m4.5 6.5 3.5 3.5 3.5-3.5" />
                </svg>
              </button>
            }
          </span>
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
        </div>
        <span class="spacer"></span>
        <span class="faint count">{{ countLabel() }}</span>
        <span class="pill" title="Tiles read again when new data arrives">
          <i class="live" aria-hidden="true"></i>Numbers to {{ stamp() }}
        </span>
        <button
          class="btn ghost small icon-btn"
          aria-label="Dashboard actions"
          [cdkMenuTriggerFor]="actions"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <circle cx="3.5" cy="8" r="1.1" />
            <circle cx="8" cy="8" r="1.1" />
            <circle cx="12.5" cy="8" r="1.1" />
          </svg>
        </button>
        @if (collapsed()) {
          <button class="btn small" (click)="setCollapsed(false)">
            <svg class="spark" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M8 1.5 9.4 6.6 14.5 8 9.4 9.4 8 14.5 6.6 9.4 1.5 8 6.6 6.6Z" />
            </svg>
            Ask
          </button>
        }
      </header>

      <ng-template #pick>
        <div class="pop-menu" cdkMenu>
          @for (d of store.list(); track d.id) {
            <button
              class="menu-item"
              cdkMenuItem
              [class.on]="d.id === store.current()?.id"
              (cdkMenuItemTriggered)="open(d.id)"
            >
              <span class="grow">{{ d.title }}</span><span class="faint">{{ d.tiles.length }}</span>
            </button>
          }
        </div>
      </ng-template>

      <ng-template #actions>
        <div class="pop-menu" cdkMenu>
          <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="newDashboard()">
            New dashboard
          </button>
          @if (store.current()) {
            <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="renaming.set(true)">
              Rename
            </button>
            <div class="menu-sep"></div>
            <button class="menu-item danger" cdkMenuItem (cdkMenuItemTriggered)="remove()">
              Delete dashboard
            </button>
          }
        </div>
      </ng-template>

      @if (store.error(); as e) {
        <p class="error">{{ e }}</p>
      }

      @if (store.loading()) {
        <div class="grid">
          @for (i of [1, 2, 3]; track i) {
            <div class="skeleton tile-skel"></div>
          }
        </div>
      } @else {
        <div
          class="grid packed"
          #grid
          cdkDropList
          cdkDropListOrientation="mixed"
          [cdkDropListData]="tiles()"
          (cdkDropListDropped)="drop($event)"
        >
          @for (t of tiles(); track t.id; let first = $first; let last = $last) {
            <app-ai-tile
              cdkDrag
              [cdkDragData]="t"
              [cdkDragStartDelay]="{ touch: 250, mouse: 0 }"
              [class.fresh]="fresh() === t.id"
              [tile]="t"
              [editable]="true"
              [first]="first"
              [last]="last"
              (remove)="removeTile(t)"
              (place)="store.moveTileTo(t.id, $event === 'start' ? 0 : tiles().length - 1)"
              (resize)="store.resizeTile(t.id, $event.width, $event.height)"
              (rechart)="store.setChart(t.id, $event)"
              (expand)="expanded.set(t.id)"
              (ask)="askAbout(t)"
            >
              <div
                class="drop-slot"
                *cdkDragPlaceholder
                [style.grid-column]="'span ' + t.width"
                [style.grid-row]="'span ' + placeholderSpan(t)"
              ></div>
            </app-ai-tile>
          }
          @for (s of slots(); track $index) {
            <button
              class="slot"
              [style.grid-column]="'span ' + s"
              [style.grid-row]="'span ' + SLOT_SPAN"
              (click)="focusChat()"
            >
              <span class="plus" aria-hidden="true">+</span>
              @if ($first && tiles().length === 0) {
                <span class="muted"
                  >Ask a question on the right, then keep the answer as a tile.</span
                >
              }
            </button>
          }
        </div>
      }
    </section>

    @if (!collapsed()) {
      <div
        class="divider"
        role="separator"
        aria-orientation="vertical"
        aria-label="Chat width"
        title="Drag to resize · double-click to reset"
        (pointerdown)="startChatResize($event)"
        (pointermove)="chatResizeMove($event)"
        (pointerup)="endChatResize()"
        (dblclick)="setChatWidth(CHAT_WIDTH.initial)"
      ></div>
    }
    <app-ai-chat
      [class.hidden]="collapsed()"
      [dashboard]="context()"
      [kept]="store.tileIds()"
      (keep)="keep($event)"
      (reveal)="reveal($event)"
      (collapse)="setCollapsed(true)"
    />

    @if (expandedTile(); as t) {
      <div class="scrim fade-in" (click)="expanded.set(null)"></div>
      <div
        class="expanded fade-in"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="t.spec.title"
      >
        <div class="ex-bar">
          <span class="faint">{{ expandedIndex() + 1 }} of {{ tiles().length }}</span>
          <span class="spacer"></span>
          <button class="btn ghost small" (click)="askAbout(t); expanded.set(null)">
            Ask about this tile
          </button>
          <button
            class="btn ghost small"
            aria-label="Previous tile"
            title="Previous (←)"
            [disabled]="expandedIndex() === 0"
            (click)="step(-1)"
          >
            ←
          </button>
          <button
            class="btn ghost small"
            aria-label="Next tile"
            title="Next (→)"
            [disabled]="expandedIndex() === tiles().length - 1"
            (click)="step(1)"
          >
            →
          </button>
          <button
            class="btn ghost small"
            aria-label="Close"
            title="Close (Esc)"
            (click)="expanded.set(null)"
          >
            ✕
          </button>
        </div>
        @for (x of [t]; track x.id) {
          <app-ai-tile class="big" [tile]="x" [height]="440" [full]="true" />
        }
      </div>
    }

    @if (undo(); as u) {
      <div class="undo-toast fade-in" role="status">
        <span>Removed “{{ u.tile.spec.title }}”</span>
        <button class="btn ghost small" (click)="restore()">Undo</button>
      </div>
    }
  `,
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 12px var(--chat-w, 400px);
      align-items: start;
    }
    :host(.collapsed) {
      grid-template-columns: minmax(0, 1fr);
    }
    .board {
      display: flex;
      flex-direction: column;
      gap: 16px;
      min-width: 0;
      padding-right: 8px;
    }
    .bar {
      display: flex;
      align-items: flex-end;
      gap: 10px;
      flex-wrap: wrap;
      min-height: 52px;
    }
    .name {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .crumb {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
    }
    .switch {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      padding: 1px 4px 1px 6px;
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      color: var(--fg-2);
      font: inherit;
      cursor: pointer;
    }
    .switch:hover,
    .switch[aria-expanded='true'] {
      background: var(--hover);
      color: var(--fg);
    }
    .switch svg,
    .icon-btn svg,
    .spark {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.4;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .icon-btn circle {
      fill: currentColor;
      stroke: none;
    }
    .icon-btn {
      width: 28px;
      padding: 0;
      justify-content: center;
    }
    h1 {
      margin: 0;
      font-size: 22px;
      font-weight: 500;
      letter-spacing: -0.015em;
      cursor: text;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .title-input {
      font-size: 16px;
      width: 280px;
    }
    .spacer {
      flex: 1;
    }
    .count {
      font-size: 12px;
      padding-bottom: 5px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 26px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      font-size: 12px;
      color: var(--fg-2);
    }
    .live {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--ok);
    }
    .grow {
      flex: 1;
    }
    .error {
      margin: 0;
      color: var(--danger);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(12, minmax(0, 1fr));
      grid-auto-flow: row dense;
      gap: 16px;
    }
    /* Masonry: every tile spans as many rows of 40 px (ROW_PX) as it needs, so short tiles stack under each other
       beside a tall one. The rows have no gap; each tile keeps a margin below it instead, so spans add up exactly. */
    .grid.packed {
      grid-auto-rows: 40px;
      row-gap: 0;
    }
    .grid.packed .slot,
    .grid.packed .drop-slot {
      min-height: 0;
      margin-bottom: 16px;
    }
    .tile-skel {
      height: 220px;
      border-radius: 12px;
    }
    .slot {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      min-height: 220px;
      padding: 24px;
      border: 1px dashed var(--line-strong);
      border-radius: 12px;
      background: color-mix(in srgb, var(--surface) 60%, transparent);
      font: inherit;
      font-size: 13px;
      color: var(--fg-3);
      cursor: pointer;
      transition:
        background var(--t-fast) var(--ease),
        border-color var(--t-fast) var(--ease);
    }
    .slot:hover {
      border-color: var(--fg-3);
      background: var(--surface);
    }
    .plus {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      background: var(--hover);
      font-size: 16px;
      color: var(--fg-2);
    }
    .drop-slot {
      min-height: 160px;
      border: 1px dashed var(--fg-3);
      border-radius: 12px;
      background: var(--hover);
    }
    .cdk-drag-preview {
      box-shadow: 0 16px 40px rgb(0 0 0 / 0.16);
      transform-origin: center;
      opacity: 0.96;
    }
    .cdk-drag-animating,
    .grid.cdk-drop-list-dragging app-ai-tile:not(.cdk-drag-placeholder) {
      transition: transform 220ms var(--ease);
    }
    .divider {
      position: sticky;
      top: 84px;
      height: calc(100vh - 120px);
      cursor: col-resize;
      touch-action: none;
    }
    .divider::after {
      content: '';
      position: absolute;
      top: 50%;
      left: 4px;
      width: 4px;
      height: 40px;
      margin-top: -20px;
      border-radius: 2px;
      background: var(--line-strong);
      opacity: 0;
      transition: opacity var(--t-fast) var(--ease);
    }
    .divider:hover::after,
    .divider:active::after {
      opacity: 1;
    }
    app-ai-chat {
      position: sticky;
      top: 84px;
      height: calc(100vh - 120px);
    }
    app-ai-chat.hidden {
      display: none;
    }
    .scrim {
      position: fixed;
      inset: 0;
      z-index: 50;
      background: rgb(0 0 0 / 0.28);
      backdrop-filter: blur(2px);
    }
    .expanded {
      position: fixed;
      z-index: 51;
      top: 6vh;
      left: 0;
      right: 0;
      margin-inline: auto;
      width: min(1100px, 92vw);
      max-height: 88vh;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 10px;
      border-radius: 16px;
      background: var(--bg);
      box-shadow: var(--shadow-pop);
    }
    .ex-bar {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 0 4px;
      font-size: 12px;
    }
    @media (max-width: 1100px) {
      :host,
      :host(.collapsed) {
        grid-template-columns: minmax(0, 1fr);
        gap: 20px;
      }
      .board {
        padding-right: 0;
      }
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .grid > * {
        grid-column: auto !important;
      }
      .divider {
        display: none;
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
  private readonly injector = inject(Injector);
  protected readonly CHAT_WIDTH = CHAT_WIDTH;

  protected readonly renaming = signal(false);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('name');
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly chat = viewChild.required(AiChat);

  protected readonly SLOT_SPAN = SLOT_SPAN;
  protected readonly tiles = computed(() => this.store.current()?.tiles ?? []);
  protected readonly countLabel = computed(() => {
    const n = this.tiles().length;
    return n === 1 ? '1 tile' : `${n} tiles`;
  });
  /** Empty places at the end of the grid, so there is always room to add to; the first row when empty. */
  protected readonly slots = computed(() => {
    const tiles = this.tiles();
    if (tiles.length === 0) return [GRID_COLUMNS / 2, GRID_COLUMNS / 2];
    // The grid packs densely: each tile goes to the first row with room for it. Every row's free end gets a slot,
    // and the slots (after the tiles) are packed the same way, so each lands in its own gap.
    const used: number[] = [];
    for (const t of tiles) {
      const w = Math.min(GRID_COLUMNS, Math.max(1, Number(t.width) || GRID_COLUMNS / 2));
      const row = used.findIndex((u) => u + w <= GRID_COLUMNS);
      if (row < 0) used.push(w);
      else used[row] += w;
    }
    return used.map((u) => GRID_COLUMNS - u).filter((g) => g >= 3);
  });
  protected readonly context = computed<DashboardContext | null>(() => {
    const d = this.store.current();
    return d
      ? {
          title: d.title,
          tiles: d.tiles.map((t) => ({
            title: t.spec.title,
            kind: t.spec.kind,
            scope: describeSpec(t.spec),
          })),
        }
      : null;
  });
  protected readonly stamp = computed(() => {
    this.data.version();
    return new Date().toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  });

  /** The tile that just arrived or was asked for: outlined for a moment. */
  protected readonly fresh = signal<string | null>(null);
  private freshTimer: ReturnType<typeof setTimeout> | undefined;

  /** The tile shown large, by id. */
  protected readonly expanded = signal<string | null>(null);
  protected readonly expandedIndex = computed(() =>
    this.tiles().findIndex((t) => t.id === this.expanded()),
  );
  protected readonly expandedTile = computed(() => this.tiles()[this.expandedIndex()] ?? null);

  /** The last removed tile, for a few seconds, so a removal can be undone. */
  protected readonly undo = signal<{ tile: DashboardTile; index: number } | null>(null);
  private undoTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly collapsed = signal(false);
  protected readonly chatWidth = signal(CHAT_WIDTH.initial);
  private chatDrag: { x: number; width: number } | null = null;

  constructor() {
    const prefs = readPrefs();
    this.collapsed.set(prefs.collapsed ?? false);
    this.chatWidth.set(
      clamp(prefs.chatWidth ?? CHAT_WIDTH.initial, CHAT_WIDTH.min, CHAT_WIDTH.max),
    );

    // Renaming starts with the name selected, ready to type over.
    effect(() => this.nameInput()?.nativeElement.select());
    void this.store.load(this.dashboardId() ?? null);
    // Keep the URL on the open dashboard, so a reload or a link opens it again.
    effect(() => {
      const id = this.store.current()?.id;
      if (id && id !== this.dashboardId())
        void this.router.navigate(['/ai', id], { replaceUrl: true });
    });
  }

  protected open(id: string): void {
    this.store.select(id);
  }

  protected drop(e: CdkDragDrop<DashboardTile[]>): void {
    if (e.previousIndex !== e.currentIndex)
      void this.store.moveTileTo((e.item.data as DashboardTile).id, e.currentIndex);
  }

  /** Keeps a tile from an answer: it flies from the answer to its place on the dashboard. */
  protected async keep(e: KeepEvent): Promise<void> {
    const added = this.store.addTile(e.tile);
    afterNextRender({ read: () => this.land(e.tile.id, e.from) }, { injector: this.injector });
    await added;
  }

  protected reveal(id: string): void {
    const el = this.tileElement(id);
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    this.flash(id);
  }

  protected removeTile(t: DashboardTile): void {
    const index = this.tiles().findIndex((x) => x.id === t.id);
    void this.store.removeTile(t.id);
    clearTimeout(this.undoTimer);
    this.undo.set({ tile: t, index });
    this.undoTimer = setTimeout(() => this.undo.set(null), 6000);
  }

  protected restore(): void {
    const u = this.undo();
    if (!u) return;
    this.undo.set(null);
    void this.store.insertTile(u.tile, u.index);
  }

  /** "Ask about this tile": the chat gets a question started about it. */
  protected askAbout(t: DashboardTile): void {
    this.toChat(`About the tile “${t.spec.title}” (${describeSpec(t.spec)}): `);
  }

  protected focusChat(): void {
    this.toChat('');
  }

  /** Opens the chat and starts a question there, once the chat shows and a closing menu gave focus back. */
  private toChat(text: string): void {
    this.setCollapsed(false);
    setTimeout(() => requestAnimationFrame(() => this.chat().draft(text)));
  }

  protected step(by: -1 | 1): void {
    const next = this.tiles()[this.expandedIndex() + by];
    if (next) this.expanded.set(next.id);
  }

  protected key(e: KeyboardEvent): void {
    if (this.expanded()) {
      if (e.key === 'Escape') this.expanded.set(null);
      else if (e.key === 'ArrowLeft') this.step(-1);
      else if (e.key === 'ArrowRight') this.step(1);
      return;
    }
    const typing =
      e.target instanceof HTMLElement &&
      e.target.closest('input, textarea, select, [contenteditable]');
    if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      this.focusChat();
    } else if (
      (e.key === 'z' || e.key === 'Z') &&
      (e.metaKey || e.ctrlKey) &&
      !typing &&
      this.undo()
    ) {
      e.preventDefault();
      this.restore();
    }
  }

  protected setCollapsed(on: boolean): void {
    this.collapsed.set(on);
    savePrefs({ collapsed: on, chatWidth: this.chatWidth() });
  }

  protected setChatWidth(px: number): void {
    this.chatWidth.set(clamp(px, CHAT_WIDTH.min, CHAT_WIDTH.max));
    savePrefs({ collapsed: this.collapsed(), chatWidth: this.chatWidth() });
  }

  protected startChatResize(e: PointerEvent): void {
    if (e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.chatDrag = { x: e.clientX, width: this.chatWidth() };
  }

  protected chatResizeMove(e: PointerEvent): void {
    if (this.chatDrag)
      this.chatWidth.set(
        clamp(this.chatDrag.width - (e.clientX - this.chatDrag.x), CHAT_WIDTH.min, CHAT_WIDTH.max),
      );
  }

  protected endChatResize(): void {
    if (!this.chatDrag) return;
    this.chatDrag = null;
    this.setChatWidth(this.chatWidth());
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

  /** The rows the drop placeholder spans: those of the dragged tile, so the grid keeps its shape while dragging. */
  protected placeholderSpan(t: DashboardTile): number {
    const span = /span (\d+)/.exec(this.tileElement(t.id)?.style.gridRow ?? '');
    return span ? Number(span[1]) : SLOT_SPAN;
  }

  private tileElement(id: string): HTMLElement | null {
    return (
      this.grid()?.nativeElement.querySelector<HTMLElement>(`[data-tile-id="${CSS.escape(id)}"]`) ??
      null
    );
  }

  private flash(id: string): void {
    clearTimeout(this.freshTimer);
    this.fresh.set(id);
    this.freshTimer = setTimeout(() => this.fresh.set(null), 2400);
  }

  /** Animates a new tile from where it was in the answer (FLIP), then outlines it for a moment. */
  private land(id: string, from: DOMRect | null): void {
    const el = this.tileElement(id);
    if (!el) return;
    this.flash(id);
    const to = el.getBoundingClientRect();
    const visible = to.top >= 0 && to.bottom <= window.innerHeight;
    if (!visible) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    if (!from || !visible || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    const s = Math.min(from.width / to.width, 1.2);
    el.animate(
      [
        {
          transformOrigin: 'top left',
          transform: `translate(${dx}px, ${dy}px) scale(${s})`,
          opacity: 0.4,
        },
        { transformOrigin: 'top left', transform: 'none', opacity: 1 },
      ],
      { duration: 560, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
    );
  }
}

interface Prefs {
  collapsed?: boolean;
  chatWidth?: number;
}

function readPrefs(): Prefs {
  try {
    return (JSON.parse(localStorage.getItem(PREFS) ?? '{}') as Prefs) ?? {};
  } catch {
    return {};
  }
}

function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS, JSON.stringify(p));
  } catch {
    // Private windows may refuse storage; the layout then resets on reload.
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
