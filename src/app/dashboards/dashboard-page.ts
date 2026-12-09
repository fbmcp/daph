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
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { DashboardTile, TileSpec } from '../api/generated/models';
import { AssistService } from '../ai/assist';
import { DataService } from '../core/data';
import { DataClock } from '../core/data-clock';
import { kioskParams, Kiosk, nextDashboard } from '../core/kiosk';
import { folderNames, groupByFolder } from './folders';
import { AiChat, KeepEvent } from '../ai/ai-chat';
import { TileCard } from './tile';
import { DashboardContext } from '../ai/assist';
import { DashboardStore, canEdit } from './dashboard-store';
import { ShareDialog } from './share-dialog';
import { DashboardDto } from '../api/generated/models';
import { describeSpec, GRID_COLUMNS, GRID_GAP, ROW_PX } from './tile-data';
import { TileFormDialog } from './tile-form';
import {
  applyFilters,
  DashboardFilters,
  filtersFromSaved,
  hasFilters,
  savedFilters,
  specToExplore,
} from './spec';
import { parseWorkflows } from '../graphs/view';
import { FilterBar } from './filter-bar';
import { addView, asView, WorkflowViews } from '../core/workflow-views';
import { Me } from '../core/me';
import { TemplateChooser } from './template-chooser';

/** The rows an empty place spans: about as tall as a chart tile (220 px and the gap below it). */
const SLOT_SPAN = Math.ceil((220 + GRID_GAP) / ROW_PX);

const CHAT_WIDTH = { min: 320, max: 640, initial: 400 };
const PREFS = 'daph.ai.layout';

/**
 * Dashboards: the user's own tiles (left) and the chat that proposes tiles for them (right).
 * It shares nothing with Explore but the data service.
 */
@Component({
  selector: 'app-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ShareDialog,
    TileCard,
    TileFormDialog,
    TemplateChooser,
    FilterBar,
    AiChat,
    CdkDropList,
    CdkDrag,
    CdkDragPlaceholder,
    CdkMenuTrigger,
    CdkMenu,
    CdkMenuItem,
  ],
  host: {
    '[class.collapsed]': 'collapsed() || !ai()',
    '[style.--chat-w.px]': 'chatWidth()',
    '(document:keydown)': 'key($event)',
  },
  template: `
    <section class="board">
      @if (kiosk.active()) {
        <!-- TV mode: the title and when the numbers are from, nothing to click. -->
        <header class="bar kiosk-bar">
          <h1>{{ store.current()?.title ?? 'My dashboard' }}</h1>
          <span class="spacer"></span>
          <span class="pill"><i class="live" aria-hidden="true"></i>Numbers to {{ stamp() }}</span>
        </header>
      } @else {
        <header class="bar">
          <div class="name">
            <span class="crumb faint">
              Dashboards
              @if (store.list().length > 1) {
                <span aria-hidden="true">/</span>
                <button
                  class="switch"
                  [cdkMenuTriggerFor]="pick"
                  aria-label="Open another dashboard"
                >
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
              <h1
                (dblclick)="store.current() && canEdit() && renaming.set(true)"
                [title]="canEdit() ? 'Double-click to rename' : ''"
              >
                {{ store.current()?.title ?? 'My dashboard' }}
              </h1>
            }
          </div>
          @if (store.current(); as d) {
            @if (!d.mine) {
              <span
                class="share-pill"
                [title]="
                  d.access === 'edit'
                    ? 'You can change its title, tiles and filters; only its owner shares or deletes it'
                    : 'Only its owner and people with edit access can change it'
                "
              >
                Shared by {{ d.ownerName }} ·
                {{ d.access === 'edit' ? 'you can edit' : 'read-only' }}
              </span>
            } @else if (d.visibility === 'everyone' || +d.sharedWith > 0) {
              <button
                class="share-pill link"
                type="button"
                title="Change who it is shared with"
                (click)="sharing.set(true)"
              >
                {{ shareLabel(d) }}
              </button>
            }
          }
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
          @if (canEdit()) {
            <button class="btn small" (click)="adding.set(true)">
              <span aria-hidden="true">+</span> Add tile
            </button>
          } @else {
            <button class="btn small" (click)="copy()">Make a copy</button>
          }
          @if (ai() && collapsed()) {
            <button class="btn small" (click)="setCollapsed(false)">
              <svg class="spark" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M8 1.5 9.4 6.6 14.5 8 9.4 9.4 8 14.5 6.6 9.4 1.5 8 6.6 6.6Z" />
              </svg>
              Ask
            </button>
          }
        </header>

        <app-filter-bar [filters]="filters()" (changed)="setFilters($event)" />
      }

      <ng-template #pick>
        <div class="pop-menu" cdkMenu>
          @for (g of groups(); track g.folder) {
            @if (g.folder; as f) {
              <div class="menu-head faint">{{ f }}</div>
            }
            @for (d of g.items; track d.id) {
              <button
                class="menu-item"
                cdkMenuItem
                [class.on]="d.id === store.current()?.id"
                (cdkMenuItemTriggered)="open(d.id)"
              >
                <span class="grow">{{ d.title }}</span>
                @if (!d.mine) {
                  <span class="faint">{{ d.ownerName }}</span>
                } @else if (d.visibility === 'everyone' || +d.sharedWith > 0) {
                  <span class="faint">shared</span>
                }
                <span class="faint">{{ d.tiles.length }}</span>
              </button>
            }
          }
        </div>
      </ng-template>

      <ng-template #actions>
        <div class="pop-menu" cdkMenu>
          <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="choosing.set(true)">
            New dashboard
          </button>
          @if (store.current(); as d) {
            <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="copy()">
              Make a copy
            </button>
            @if (canEdit()) {
              <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="renaming.set(true)">
                Rename
              </button>
            }
            <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="openKiosk(0)">
              TV mode
            </button>
            <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="openKiosk(60)">
              TV mode, rotate every minute
            </button>
            @if (d.mine) {
              <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="moveToFolder()">
                {{ d.folder ? 'Move to folder… (' + d.folder + ')' : 'Move to folder…' }}
              </button>
              <button class="menu-item" cdkMenuItem (cdkMenuItemTriggered)="sharing.set(true)">
                Share…
              </button>
              <div class="menu-sep"></div>
              <button class="menu-item danger" cdkMenuItem (cdkMenuItemTriggered)="remove()">
                Delete dashboard
              </button>
            }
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
          [cdkDropListDisabled]="!canEdit() || kiosk.active()"
          cdkDropListOrientation="mixed"
          [cdkDropListData]="tiles()"
          (cdkDropListDropped)="drop($event)"
        >
          @for (t of tiles(); track t.id; let first = $first; let last = $last) {
            @let v = shown().get(t.id)!;
            <app-tile
              cdkDrag
              [cdkDragData]="t"
              [cdkDragStartDelay]="{ touch: 250, mouse: 0 }"
              [class.fresh]="fresh() === t.id"
              [tile]="v.tile"
              [kept]="v.kept"
              [editable]="!kiosk.active()"
              [askable]="ai()"
              [locked]="!canEdit() || kiosk.active()"
              [first]="first"
              [last]="last"
              (remove)="removeTile(t)"
              (place)="store.moveTileTo(t.id, $event === 'start' ? 0 : tiles().length - 1)"
              (resize)="store.resizeTile(t.id, $event.width, $event.height)"
              (rechart)="store.setChart(t.id, $event)"
              (expand)="expanded.set(t.id)"
              (edit)="editing.set(t)"
              (ask)="askAbout(v.tile)"
              [saveable]="!kiosk.active() && me.canChangeWorkflows() && savable(t.spec)"
              (saveView)="saveToWorkflow(t.spec)"
            >
              <div
                class="drop-slot"
                *cdkDragPlaceholder
                [style.grid-column]="'span ' + t.width"
                [style.grid-row]="'span ' + placeholderSpan(t)"
              ></div>
            </app-tile>
          }
          @for (s of canEdit() && !kiosk.active() ? slots() : []; track $index) {
            <button
              class="slot"
              [style.grid-column]="'span ' + s"
              [style.grid-row]="'span ' + SLOT_SPAN"
              (click)="adding.set(true)"
            >
              <span class="plus" aria-hidden="true">+</span>
              @if ($first && tiles().length === 0) {
                <span class="muted">
                  Add a tile{{
                    ai() ? ', or ask a question on the right and keep the answer' : ''
                  }}.
                </span>
              }
            </button>
          }
        </div>
      }
    </section>

    @if (ai() && !collapsed()) {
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
    @if (ai()) {
      <app-ai-chat
        [class.hidden]="collapsed()"
        [dashboard]="context()"
        [kept]="store.tileIds()"
        (keep)="keep($event)"
        (reveal)="reveal($event)"
        (collapse)="setCollapsed(true)"
      />
    }

    @if (adding()) {
      <app-tile-form (added)="addTile($event)" (closed)="adding.set(false)" />
    }
    @if (editing(); as t) {
      <app-tile-form [tile]="t" (added)="saveTile($event)" (closed)="editing.set(null)" />
    }

    @if (choosing()) {
      <app-template-chooser (closed)="choosing.set(false)" />
    }
    @if (sharing() && store.current(); as d) {
      <app-share-dialog [dashboard]="d" (closed)="sharing.set(false)" />
    }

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
          <button class="btn ghost small" (click)="openInExplore(t)">Open in Explore</button>
          @if (ai()) {
            <button class="btn ghost small" (click)="askAbout(t); expanded.set(null)">
              Ask about this tile
            </button>
          }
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
          <app-tile
            class="big"
            [tile]="x"
            [kept]="shown().get(x.id)?.kept ?? []"
            [height]="440"
            [full]="true"
          />
        }
      </div>
    }

    @if (notice(); as n) {
      <div class="undo-toast fade-in" role="status">
        <span>{{ n }}</span>
        <button class="btn ghost small" (click)="notice.set(null)">Close</button>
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
    .share-pill {
      align-self: flex-end;
      padding: 2px 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      color: var(--fg-2);
      font-size: 12px;
    }
    button.share-pill.link {
      background: none;
      font: inherit;
      font-size: 12px;
      cursor: pointer;
    }
    button.share-pill.link:hover {
      border-color: var(--line-strong);
      color: var(--fg);
    }
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 12px var(--chat-w, 400px);
      align-items: start;
    }
    :host(.collapsed) {
      grid-template-columns: minmax(0, 1fr);
    }
    .menu-head {
      padding: 6px 12px 2px;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .kiosk-bar {
      align-items: center;
    }
    .kiosk-bar h1 {
      margin: 0;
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
    .grid.cdk-drop-list-dragging app-tile:not(.cdk-drag-placeholder) {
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
export class DashboardPage {
  /** From the route: /dashboards/:dashboardId. */
  readonly dashboardId = input<string>();
  /** `?ask=1`, from the header's Ask button: open the chat, ready to type. */
  readonly ask = input<string>();
  /** `?add=1`, from the Overview: open "Add tile". */
  readonly add = input<string>();
  /** The filter bar, from the URL: a range name, a workflow id and a terminal. */
  readonly range = input<string>();
  /** A fixed time (ISO), when `range` is unset. */
  readonly from = input<string>();
  readonly to = input<string>();
  readonly wf = input<string>();
  readonly t = input<string>();
  /**
   * The filter bar: the dashboard's saved filters, unless the URL sets some (a link from elsewhere), which then win
   * until the bar is changed.
   */
  protected readonly filters = computed<DashboardFilters>(() => {
    const url = {
      range: this.range() || undefined,
      from: this.from() || undefined,
      to: this.to() || undefined,
      ...(this.wf() ? { workflows: parseWorkflows(this.wf()) } : {}),
      terminal: this.t() || undefined,
    };
    if (hasFilters(url)) return url;
    return filtersFromSaved(this.store.current()?.filters);
  });
  /** Each tile as the filter bar shows it, by id. The saved tiles stay as they are. */
  protected readonly shown = computed(() => {
    const f = this.filters();
    return new Map(
      this.tiles().map((t) => {
        const r = applyFilters(t.spec, f);
        return [t.id, { tile: { ...t, spec: r.spec }, kept: r.kept }];
      }),
    );
  });
  /** TV mode (`?kiosk=1`): no controls, and no chat. */
  protected readonly kiosk = inject(Kiosk);
  /** Whether an assistant is configured: the chat and "Ask" show only then. Never in TV mode. */
  private readonly assist = inject(AssistService);
  protected readonly ai = computed(() => this.assist.available() && !this.kiosk.active());
  protected readonly adding = signal(false);
  /** The tile "Edit tile" is changing. */
  protected readonly editing = signal<DashboardTile | null>(null);
  protected readonly choosing = signal(false);

  protected readonly store = inject(DashboardStore);
  private readonly router = inject(Router);
  private readonly data = inject(DataService);
  private readonly clock = inject(DataClock);
  private readonly injector = inject(Injector);
  protected readonly CHAT_WIDTH = CHAT_WIDTH;

  protected readonly renaming = signal(false);
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('name');
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly chat = viewChild(AiChat);

  protected readonly SLOT_SPAN = SLOT_SPAN;
  protected readonly tiles = computed(() => this.store.current()?.tiles ?? []);
  /** The open dashboard is the user's own; another user's shared dashboard is read-only. */
  /** The owner, or someone with edit access: may change tiles, title and filters. */
  protected readonly canEdit = computed(() => canEdit(this.store.current()));
  /** Only the owner shares, renames-by-menu and deletes. */
  protected readonly isOwner = computed(() => this.store.current()?.mine ?? true);
  protected readonly sharing = signal(false);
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
  /** Where the tiles' numbers end: now, or the newest data when that is older (with its year then). */
  protected readonly stamp = computed(() => {
    this.data.version();
    const now = Math.floor(Date.now() / 1000);
    const at = this.clock.at(now);
    return new Date(at * 1000).toLocaleString(undefined, {
      day: 'numeric',
      month: 'short',
      ...(at < now ? { year: 'numeric' } : {}),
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
  /** The expanded tile, as the filter bar shows it. */
  protected readonly expandedTile = computed(() => {
    const t = this.tiles()[this.expandedIndex()];
    return t ? (this.shown().get(t.id)?.tile ?? t) : null;
  });

  /** The last removed tile, for a few seconds, so a removal can be undone. */
  protected readonly undo = signal<{ tile: DashboardTile; index: number } | null>(null);
  /** What saving a tile to its workflow said. */
  protected readonly notice = signal<string | null>(null);
  private readonly workflowViews = inject(WorkflowViews);
  protected readonly me = inject(Me);

  /** A tile of one workflow's data can become one of its views (docs/features/graphs.md). */
  protected savable(spec: TileSpec): boolean {
    return !!spec.workflow && typeof asView(spec, spec.workflow) !== 'string';
  }

  /** Saves the tile's own spec (not the filter bar's) as a view of its workflow. */
  protected async saveToWorkflow(spec: TileSpec): Promise<void> {
    const wf = spec.workflow;
    const view = wf ? asView(spec, wf) : null;
    if (!wf || !view || typeof view === 'string') return;
    try {
      const revision = await this.workflowViews.change(wf, addView(view));
      this.notice.set(`Saved “${spec.title}” as a view of ${wf} (revision ${revision}).`);
    } catch (e) {
      this.notice.set((e as Error).message);
    }
  }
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
    // Keep the URL on the open dashboard, so a reload or a link opens it again.
    // Only `current` is tracked: a new id in the URL is handled below, not undone here.
    effect(() => {
      const id = this.store.current()?.id;
      if (id && id !== untracked(this.dashboardId))
        void this.router.navigate(['/dashboards', id], {
          replaceUrl: true,
          queryParamsHandling: 'preserve',
        });
    });
    // Load the list once the route's id is known (inputs are not set yet in the constructor). Later, a link to
    // another dashboard reuses this page: open the dashboard it names.
    let first = true;
    effect(() => {
      const id = this.dashboardId() ?? null;
      untracked(() => {
        if (first) {
          first = false;
          void this.store.load(id);
          return;
        }
        if (!id || this.store.loading() || id === this.store.current()?.id) return;
        if (this.store.list().some((d) => d.id === id)) this.store.select(id);
        else void this.store.load(id);
      });
    });
    // Add: open the form once, then drop the parameter so a reload does not open it again.
    effect(() => {
      if (!this.add() || this.store.loading()) return;
      untracked(() => {
        this.adding.set(true);
        void this.router.navigate([], {
          queryParams: { add: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });
    });
    // Ask: open the chat once, then drop the parameter so a reload does not open it again.
    effect(() => {
      if (!this.ask() || !this.dashboardId() || !this.ai()) return;
      untracked(() => {
        this.focusChat();
        void this.router.navigate([], {
          queryParams: { ask: null },
          queryParamsHandling: 'merge',
          replaceUrl: true,
        });
      });
    });
    // TV mode with `rotate=<seconds>`: show each dashboard in turn, wrapping around.
    effect((onCleanup) => {
      const seconds = this.kiosk.rotate();
      if (!this.kiosk.active() || seconds <= 0) return;
      const timer = setInterval(() => {
        const next = nextDashboard(
          this.store.list().map((d) => d.id),
          this.store.current()?.id ?? null,
        );
        if (next && next !== this.store.current()?.id) this.store.select(next);
      }, seconds * 1000);
      onCleanup(() => clearInterval(timer));
    });
  }

  protected open(id: string): void {
    this.store.select(id);
  }

  protected readonly groups = computed(() => groupByFolder(this.store.list()));

  /** Asks for a folder name (an existing one, or a new one); empty takes the dashboard out of its folder. */
  protected moveToFolder(): void {
    const d = this.store.current();
    if (!d) return;
    const known = folderNames(this.store.list());
    const hint = known.length > 0 ? `\nFolders so far: ${known.join(', ')}` : '';
    const answer = prompt(`Folder for “${d.title}” (empty: no folder)${hint}`, d.folder ?? '');
    if (answer !== null) void this.store.setFolder(answer);
  }

  /** Opens the open dashboard in TV mode, optionally rotating through all dashboards. */
  protected openKiosk(rotate: number): void {
    const id = this.store.current()?.id;
    if (!id) return;
    void this.router.navigate(['/dashboards', id], { queryParams: kioskParams(rotate) });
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
    setTimeout(() => requestAnimationFrame(() => this.chat()?.draft(text)));
  }

  protected step(by: -1 | 1): void {
    const next = this.tiles()[this.expandedIndex() + by];
    if (next) this.expanded.set(next.id);
  }

  protected key(e: KeyboardEvent): void {
    if (this.adding()) return;
    if (this.choosing()) return;
    if (this.expanded()) {
      if (e.key === 'Escape') this.expanded.set(null);
      else if (e.key === 'ArrowLeft') this.step(-1);
      else if (e.key === 'ArrowRight') this.step(1);
      return;
    }
    const typing =
      e.target instanceof HTMLElement &&
      e.target.closest('input, textarea, select, [contenteditable]');
    if (e.key === '/' && this.ai() && !typing && !e.metaKey && !e.ctrlKey) {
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

  /** Adds a tile from "Add tile", then shows where it landed. */
  protected async addTile(tile: DashboardTile): Promise<void> {
    this.adding.set(false);
    const added = this.store.addTile(tile);
    afterNextRender({ read: () => this.reveal(tile.id) }, { injector: this.injector });
    await added;
  }
  /** Puts an edited tile in place of the old one. */
  protected async saveTile(tile: DashboardTile): Promise<void> {
    this.editing.set(null);
    await this.store.replaceTile(tile);
  }
  /** What the pill says about who a dashboard of the user's own is shared with. */
  protected shareLabel(d: DashboardDto): string {
    const n = Number(d.sharedWith);
    const people = n === 1 ? '1 person' : `${n} people`;
    if (d.visibility === 'everyone')
      return n > 0 ? `Everyone can view · ${people} by name` : 'Shared with everyone';
    return `Shared with ${people}`;
  }
  /** Makes the open dashboard the user's own, then opens the copy. */
  protected async copy(): Promise<void> {
    await this.store.copy();
  }
  /**
   * Saves the filter bar with the dashboard, and drops filters the URL set, so the saved ones show. On another
   * user's shared dashboard, or before the user has any dashboard to save them in, the filters stay in the URL only.
   */
  protected setFilters(f: DashboardFilters): void {
    if (!this.canEdit() || !this.store.current()) {
      void this.router.navigate([], {
        queryParams: {
          range: f.range ?? null,
          from: f.from ?? null,
          to: f.to ?? null,
          wf: f.workflows?.length ? f.workflows.join(',') : null,
          t: f.terminal ?? null,
        },
        queryParamsHandling: 'merge',
      });
      return;
    }
    void this.store.setFilters(hasFilters(f) ? savedFilters(f) : null);
    if (this.range() || this.from() || this.to() || this.wf() || this.t())
      void this.router.navigate([], {
        queryParams: { range: null, from: null, to: null, wf: null, t: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
  }
  protected openInExplore(t: DashboardTile): void {
    const to = specToExplore(t.spec, this.clock.at());
    void this.router.navigate(to.path, { queryParams: to.query });
  }

  protected async remove(): Promise<void> {
    const d = this.store.current();
    if (!d || !confirm(`Delete “${d.title}”? Its tiles go with it.`)) return;
    await this.store.remove();
    if (!this.store.current()) void this.router.navigate(['/dashboards'], { replaceUrl: true });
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
