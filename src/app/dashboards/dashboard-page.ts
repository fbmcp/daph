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
  OnChanges,
  untracked,
  viewChild,
} from '@angular/core';
import { Router } from '@angular/router';
import { AiChat, KeepEvent } from '../ai/ai-chat';
import { AssistService } from '../ai/assist';
import { PORTAL_CONFIG } from '../core/config';
import { kioskParams, Kiosk, nextDashboard } from '../core/kiosk';
import { Access } from '../core/access';
import { asView } from '../core/workflow-views';
import type { DashboardDto, DashboardTile, TileSpec } from '../data/dashboard-types';
import { parseWorkflows } from '../graphs/view';
import { CHAT_WIDTH, DashboardPageBloc } from './dashboard-page.bloc';
import { FilterBar } from './filter-bar';
import { ShareDialog } from './share-dialog';
import { TemplateChooser } from './template-chooser';
import { TileCard } from './tile';
import { describeSpec, GRID_GAP, ROW_PX } from './tile-data';
import { TileFormDialog } from './tile-form';

/** The rows an empty place spans: about as tall as a chart tile (220 px and the gap below it). */
const SLOT_SPAN = Math.ceil((220 + GRID_GAP) / ROW_PX);

/**
 * Dashboards: the user's own tiles (left) and the chat that proposes tiles for them (right).
 * It shares nothing with Explore but the data service.
 */
@Component({
  selector: 'app-dashboard-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [DashboardPageBloc],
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
          <h1>{{ current()?.title ?? 'My dashboard' }}</h1>
          <span class="spacer"></span>
          <span class="pill"><i class="live" aria-hidden="true"></i>Numbers to {{ stamp() }}</span>
        </header>
      } @else {
        <header class="bar">
          <div class="name">
            <span class="crumb faint">
              Dashboards
              @if (list().length > 1) {
                <span aria-hidden="true">/</span>
                <button
                  class="switch"
                  [cdkMenuTriggerFor]="pick"
                  aria-label="Open another dashboard"
                >
                  {{ list().length }} dashboards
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
                [value]="current()?.title ?? ''"
                (keydown.enter)="rename(name.value)"
                (keydown.escape)="bloc.add({ type: 'renameShown', shown: false })"
                (blur)="rename(name.value)"
              />
            } @else {
              <h1
                (dblclick)="
                  current() && canEdit() && bloc.add({ type: 'renameShown', shown: true })
                "
                [title]="canEdit() ? 'Double-click to rename' : ''"
              >
                {{ current()?.title ?? 'My dashboard' }}
              </h1>
            }
          </div>
          @if (current(); as d) {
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
                (click)="bloc.add({ type: 'shareShown', shown: true })"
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
            <button class="btn small" (click)="bloc.add({ type: 'addFormShown', shown: true })">
              <span aria-hidden="true">+</span> Add tile
            </button>
          } @else {
            <button class="btn small" (click)="bloc.add({ type: 'copyPressed' })">
              Make a copy
            </button>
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

        <app-filter-bar
          [filters]="filters()"
          (changed)="bloc.add({ type: 'filtersChanged', filters: $event })"
        />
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
                [class.on]="d.id === current()?.id"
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
          <button
            class="menu-item"
            cdkMenuItem
            (cdkMenuItemTriggered)="bloc.add({ type: 'chooserShown', shown: true })"
          >
            New dashboard
          </button>
          @if (current(); as d) {
            <button
              class="menu-item"
              cdkMenuItem
              (cdkMenuItemTriggered)="bloc.add({ type: 'copyPressed' })"
            >
              Make a copy
            </button>
            @if (canEdit()) {
              <button
                class="menu-item"
                cdkMenuItem
                (cdkMenuItemTriggered)="bloc.add({ type: 'renameShown', shown: true })"
              >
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
              @if (canShare) {
                <button
                  class="menu-item"
                  cdkMenuItem
                  (cdkMenuItemTriggered)="bloc.add({ type: 'shareShown', shown: true })"
                >
                  Share…
                </button>
              }
              <div class="menu-sep"></div>
              <button class="menu-item danger" cdkMenuItem (cdkMenuItemTriggered)="remove()">
                Delete dashboard
              </button>
            }
          }
        </div>
      </ng-template>

      @if (loadError(); as e) {
        <p class="error">{{ e }}</p>
      }

      @if (loading()) {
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
              (place)="
                bloc.add({
                  type: 'tileMoved',
                  id: t.id,
                  index: $event === 'start' ? 0 : tiles().length - 1,
                })
              "
              (resize)="
                bloc.add({
                  type: 'tileResized',
                  id: t.id,
                  width: $event.width,
                  height: $event.height,
                })
              "
              (rechart)="bloc.add({ type: 'tileRecharted', id: t.id, chart: $event })"
              (expand)="bloc.add({ type: 'tileExpanded', id: t.id })"
              (edit)="bloc.add({ type: 'editFormShown', tile: t })"
              (ask)="askAbout(v.tile)"
              [saveable]="!kiosk.active() && access.may('workflows.manage') && savable(t.spec)"
              (saveView)="bloc.add({ type: 'savedAsView', spec: t.spec })"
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
              (click)="bloc.add({ type: 'addFormShown', shown: true })"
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
        [scope]="bloc.scope()"
        [kept]="bloc.tileIds()"
        (keep)="keep($event)"
        (reveal)="reveal($event)"
        (collapse)="setCollapsed(true)"
      />
    }

    @if (adding()) {
      <app-tile-form
        (added)="addTile($event)"
        (closed)="bloc.add({ type: 'addFormShown', shown: false })"
      />
    }
    @if (editing(); as t) {
      <app-tile-form
        [tile]="t"
        (added)="saveTile($event)"
        (closed)="bloc.add({ type: 'editFormShown', tile: null })"
      />
    }

    @if (choosing()) {
      <app-template-chooser (closed)="bloc.add({ type: 'chooserShown', shown: false })" />
    }
    @if (sharing() && current(); as d) {
      <app-share-dialog [dashboard]="d" (closed)="bloc.add({ type: 'shareShown', shown: false })" />
    }

    @if (expandedTile(); as t) {
      <div class="scrim fade-in" (click)="bloc.add({ type: 'tileExpanded', id: null })"></div>
      <div
        class="expanded fade-in"
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="t.spec.title"
      >
        <div class="ex-bar">
          <span class="faint">{{ expandedIndex() + 1 }} of {{ tiles().length }}</span>
          <span class="spacer"></span>
          @if (ai()) {
            <button
              class="btn ghost small"
              (click)="askAbout(t); bloc.add({ type: 'tileExpanded', id: null })"
            >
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
            (click)="bloc.add({ type: 'tileExpanded', id: null })"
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
        <button class="btn ghost small" (click)="bloc.add({ type: 'noticeShown', text: null })">
          Close
        </button>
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
      border-radius: var(--r-pill);
      color: var(--fg-2);
      font-size: var(--fs-xs);
    }
    button.share-pill.link {
      background: none;
      font: inherit;
      font-size: var(--fs-xs);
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
      font-size: var(--fs-2xs);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-xl);
      font-weight: var(--fw-medium);
      letter-spacing: -0.015em;
      cursor: text;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .title-input {
      font-size: var(--fs-lg);
      width: 280px;
    }
    .spacer {
      flex: 1;
    }
    .count {
      font-size: var(--fs-xs);
      padding-bottom: 5px;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 26px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      font-size: var(--fs-xs);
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
      grid-auto-flow: row;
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
      font-size: var(--fs-sm);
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
      font-size: var(--fs-lg);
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
      top: calc(var(--topbar-h) + 28px);
      height: calc(100vh - var(--topbar-h) - 64px);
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
      top: calc(var(--topbar-h) + 28px);
      height: calc(100vh - var(--topbar-h) - 64px);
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
      font-size: var(--fs-xs);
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
export class DashboardPage implements OnChanges {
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

  protected readonly bloc = inject(DashboardPageBloc);
  /** TV mode (`?kiosk=1`): no controls, and no chat. */
  protected readonly kiosk = inject(Kiosk);
  /** Whether an assistant is configured: the chat and "Ask" show only then. Never in TV mode. */
  private readonly assist = inject(AssistService);
  protected readonly ai = computed(() => this.assist.available() && !this.kiosk.active());
  protected readonly access = inject(Access);
  /** Users who are strangers to each other have no one to share with. */
  protected readonly canShare = !inject(PORTAL_CONFIG, { optional: true })?.separateUsers;
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected readonly CHAT_WIDTH = CHAT_WIDTH;
  protected readonly SLOT_SPAN = SLOT_SPAN;

  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('name');
  private readonly grid = viewChild<ElementRef<HTMLElement>>('grid');
  private readonly chat = viewChild(AiChat);

  protected readonly current = this.bloc.current;
  protected readonly list = this.bloc.list;
  protected readonly loading = this.bloc.loading;
  protected readonly loadError = this.bloc.loadError;
  protected readonly tiles = this.bloc.tiles;
  protected readonly canEdit = this.bloc.canEdit;
  protected readonly groups = this.bloc.groups;
  protected readonly filters = this.bloc.filters;
  protected readonly shown = this.bloc.shown;
  protected readonly countLabel = this.bloc.countLabel;
  protected readonly slots = this.bloc.slots;
  protected readonly context = this.bloc.context;
  protected readonly stamp = this.bloc.stamp;
  protected readonly expandedIndex = this.bloc.expandedIndex;
  protected readonly expandedTile = this.bloc.expandedTile;
  protected readonly adding = computed(() => this.bloc.state().adding);
  protected readonly editing = computed(() => this.bloc.state().editing);
  protected readonly choosing = computed(() => this.bloc.state().choosing);
  protected readonly sharing = computed(() => this.bloc.state().sharing);
  protected readonly renaming = computed(() => this.bloc.state().renaming);
  protected readonly expanded = computed(() => this.bloc.state().expanded);
  protected readonly fresh = computed(() => this.bloc.state().fresh);
  protected readonly undo = computed(() => this.bloc.state().undo);
  protected readonly notice = computed(() => this.bloc.state().notice);
  protected readonly collapsed = computed(() => this.bloc.state().collapsed);
  protected readonly chatWidth = computed(() => this.bloc.state().chatWidth);

  private chatDrag: { x: number; width: number } | null = null;

  constructor() {
    // Renaming starts with the name selected, ready to type over.
    effect(() => this.nameInput()?.nativeElement.select());
    // Keep the URL on the open dashboard, so a reload or a link opens it again.
    // Only `current` is tracked: a new id in the URL is handled below, not undone here.
    effect(() => {
      const id = this.current()?.id;
      if (id && id !== untracked(this.dashboardId))
        void this.router.navigate(['/dashboards', id], {
          replaceUrl: true,
          queryParamsHandling: 'preserve',
        });
    });
    // The route's id is known only now: inputs are not set yet in the constructor.
    effect(() => {
      const id = this.dashboardId() ?? null;
      untracked(() => this.bloc.add({ type: 'routed', id }));
    });
    // Add: open the form once, then drop the parameter so a reload does not open it again.
    effect(() => {
      if (!this.add() || this.loading()) return;
      untracked(() => {
        this.bloc.add({ type: 'addFormShown', shown: true });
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
          this.list().map((d) => d.id),
          this.current()?.id ?? null,
        );
        if (next && next !== this.current()?.id)
          this.bloc.add({ type: 'dashboardPicked', id: next });
      }, seconds * 1000);
      onCleanup(() => clearInterval(timer));
    });
  }

  ngOnChanges(): void {
    this.bloc.add({
      type: 'urlFiltersRead',
      filters: {
        range: this.range() || undefined,
        from: this.from() || undefined,
        to: this.to() || undefined,
        ...(this.wf() ? { workflows: parseWorkflows(this.wf()) } : {}),
        terminal: this.t() || undefined,
      },
    });
  }

  /** A tile of one workflow's data can become one of its views. */
  protected savable(spec: TileSpec): boolean {
    return !!spec.workflow && typeof asView(spec, spec.workflow) !== 'string';
  }

  protected open(id: string): void {
    this.bloc.add({ type: 'dashboardPicked', id });
  }

  /** Asks for a folder name (an existing one, or a new one); empty takes the dashboard out of its folder. */
  protected moveToFolder(): void {
    const d = this.current();
    if (!d) return;
    const known = this.bloc.folderNames();
    const hint = known.length > 0 ? `\nFolders so far: ${known.join(', ')}` : '';
    const name = prompt(`Folder for “${d.title}” (empty: no folder)${hint}`, d.folder ?? '');
    if (name !== null) this.bloc.add({ type: 'folderPicked', name });
  }

  /** Opens the open dashboard in TV mode, optionally rotating through all dashboards. */
  protected openKiosk(rotate: number): void {
    const id = this.current()?.id;
    if (!id) return;
    void this.router.navigate(['/dashboards', id], { queryParams: kioskParams(rotate) });
  }

  protected drop(e: CdkDragDrop<DashboardTile[]>): void {
    if (e.previousIndex !== e.currentIndex) {
      const id = (e.item.data as DashboardTile).id;
      this.bloc.add({ type: 'tileMoved', id, index: e.currentIndex });
    }
  }

  /** Keeps a tile from an answer: it flies from the answer to its place on the dashboard. */
  protected keep(e: KeepEvent): void {
    this.bloc.add({ type: 'tileAdded', tile: e.tile });
    afterNextRender({ read: () => this.land(e.tile.id, e.from) }, { injector: this.injector });
  }

  protected reveal(id: string): void {
    this.tileElement(id)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    this.flash(id);
  }

  protected removeTile(tile: DashboardTile): void {
    const index = this.tiles().findIndex((x) => x.id === tile.id);
    this.bloc.add({ type: 'tileRemoved', tile, index });
  }

  protected restore(): void {
    this.bloc.add({ type: 'undoPressed' });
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
    if (next) this.bloc.add({ type: 'tileExpanded', id: next.id });
  }

  protected key(e: KeyboardEvent): void {
    if (this.adding()) return;
    if (this.choosing()) return;
    if (this.expanded()) {
      if (e.key === 'Escape') this.bloc.add({ type: 'tileExpanded', id: null });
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

  protected setCollapsed(collapsed: boolean): void {
    this.bloc.add({ type: 'chatCollapsed', collapsed });
  }

  protected setChatWidth(width: number): void {
    this.bloc.add({ type: 'chatWidthSet', width });
  }

  protected startChatResize(e: PointerEvent): void {
    if (e.button !== 0) return;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    this.chatDrag = { x: e.clientX, width: this.chatWidth() };
  }

  protected chatResizeMove(e: PointerEvent): void {
    if (!this.chatDrag) return;
    const width = this.chatDrag.width - (e.clientX - this.chatDrag.x);
    this.bloc.add({ type: 'chatDragged', width });
  }

  protected endChatResize(): void {
    if (!this.chatDrag) return;
    this.chatDrag = null;
    this.setChatWidth(this.chatWidth());
  }

  protected rename(title: string): void {
    this.bloc.add({ type: 'renamed', title });
  }

  /** Adds a tile from "Add tile", then shows where it landed. */
  protected addTile(tile: DashboardTile): void {
    this.bloc.add({ type: 'tileAdded', tile });
    afterNextRender({ read: () => this.reveal(tile.id) }, { injector: this.injector });
  }

  /** Puts an edited tile in place of the old one. */
  protected saveTile(tile: DashboardTile): void {
    this.bloc.add({ type: 'tileSaved', tile });
  }

  /** What the pill says about who a dashboard of the user's own is shared with. */
  protected shareLabel(d: DashboardDto): string {
    const n = Number(d.sharedWith);
    const people = n === 1 ? '1 person' : `${n} people`;
    if (d.visibility === 'everyone')
      return n > 0 ? `Everyone can view · ${people} by name` : 'Shared with everyone';
    return `Shared with ${people}`;
  }

  protected remove(): void {
    const d = this.current();
    if (d && confirm(`Delete “${d.title}”? Its tiles go with it.`))
      this.bloc.add({ type: 'deleteConfirmed' });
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
    this.bloc.add({ type: 'tileFlashed', id });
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
