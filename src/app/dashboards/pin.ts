// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { checkTile } from '../api/generated/functions';
import { DashboardStore } from './dashboard-store';
import { newTileId, PinOption } from './spec';
import { defaultWidth } from './tile-data';

const NEW = '__new__';

/**
 * "Pin": keeps what Explore shows as a tile on a dashboard (docs/features/dashboards.md). The user picks
 * one of the view's options and a dashboard, or starts a new one. fbmcp-c checks the tile first, like
 * the assistant's tiles.
 */
@Component({
  selector: 'app-pin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: {
    '(document:click)': 'outside($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
  template: `
    <button
      class="btn small"
      [disabled]="!options().length"
      [attr.aria-expanded]="open()"
      [title]="options().length ? 'Keep this as a tile on a dashboard' : 'Open a rule to pin it'"
      (click)="toggle()"
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M10 2.5 13.5 6 11 7.5 8.5 12 4 7.5 8.5 5Z M6 10l-3.5 3.5" />
      </svg>
      Pin
    </button>
    @if (open()) {
      <div class="pop fade-in" role="dialog" aria-label="Pin to a dashboard">
        <p class="title">Pin to a dashboard</p>
        <fieldset>
          <legend class="faint">What</legend>
          @for (o of options(); track o.label; let i = $index) {
            <label class="choice">
              <input type="radio" name="pin-what" [checked]="pick() === i" (change)="pick.set(i)" />
              <span>
                {{ o.label }}
                <span class="faint mono small">{{ o.spec.title }}</span>
              </span>
            </label>
          }
        </fieldset>
        <label class="field">
          <span class="faint">Dashboard</span>
          <select class="input" (change)="target.set($any($event.target).value)">
            @for (d of ownLists(); track d.id) {
              <option [value]="d.id" [selected]="target() === d.id">{{ d.title }}</option>
            }
            <option [value]="NEW" [selected]="target() === NEW">New dashboard…</option>
          </select>
        </label>
        @if (target() === NEW) {
          <input
            class="input"
            aria-label="New dashboard name"
            placeholder="Dashboard name"
            [value]="newName()"
            (input)="newName.set($any($event.target).value)"
          />
        }
        @if (error(); as e) {
          <p class="error">{{ e }}</p>
        }
        @if (done(); as d) {
          <p class="ok">
            Pinned to <b>{{ d.title }}</b>.
            <a [routerLink]="['/dashboards', d.id]">Open it ›</a>
          </p>
        }
        <div class="actions">
          <button class="btn ghost small" (click)="open.set(false)">Close</button>
          <button class="btn primary small" [disabled]="busy()" (click)="pin()">
            {{ busy() ? 'Pinning…' : 'Pin' }}
          </button>
        </div>
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-block;
    }
    svg {
      width: 14px;
      height: 14px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.4;
      stroke-linejoin: round;
      stroke-linecap: round;
    }
    .pop {
      position: absolute;
      right: 0;
      top: calc(100% + 6px);
      z-index: 20;
      display: flex;
      flex-direction: column;
      gap: 10px;
      width: min(340px, 86vw);
      padding: 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      box-shadow: var(--shadow-pop);
      text-align: left;
    }
    .title {
      margin: 0;
      font-weight: 500;
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend,
    .field > span {
      margin-bottom: 4px;
      font-size: 12px;
    }
    .choice {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 13px;
      cursor: pointer;
    }
    .choice input {
      margin-top: 3px;
    }
    .choice > span {
      display: flex;
      flex-direction: column;
    }
    .small {
      font-size: 11.5px;
    }
    .field {
      display: flex;
      flex-direction: column;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .error,
    .ok {
      margin: 0;
      font-size: 13px;
    }
    .error {
      color: var(--danger);
    }
    .ok b {
      font-weight: 500;
    }
  `,
})
export class Pin {
  /** What the current view can become. */
  readonly options = input.required<PinOption[]>();

  protected readonly store = inject(DashboardStore);
  private readonly api = inject(Api);
  private readonly host = inject(ElementRef<HTMLElement>);
  protected readonly NEW = NEW;

  protected readonly open = signal(false);
  protected readonly pick = linkedSignal({ source: this.options, computation: () => 0 });
  protected readonly target = signal<string>(NEW);
  protected readonly newName = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<{ id: string; title: string } | null>(null);
  protected readonly ownLists = computed(() => this.store.list().filter((d) => d.mine));
  private readonly chosen = computed(() => this.options()[this.pick()] ?? this.options()[0]);

  protected async toggle(): Promise<void> {
    this.open.set(!this.open());
    this.error.set(null);
    this.done.set(null);
    if (!this.open()) return;
    // The dashboards list: read once per visit, and again if it failed.
    if (!this.store.list().length) await this.store.load(this.store.current()?.id ?? null);
    // Only the user's own dashboards take pins; shared ones of others are read-only.
    const list = this.store.list().filter((d) => d.mine);
    if (this.target() === NEW || !list.some((d) => d.id === this.target()))
      this.target.set(
        (this.store.current()?.mine ? this.store.current()?.id : undefined) ?? list[0]?.id ?? NEW,
      );
  }

  protected async pin(): Promise<void> {
    const option = this.chosen();
    if (!option || this.busy()) return;
    this.busy.set(true);
    this.error.set(null);
    this.done.set(null);
    try {
      const spec = await this.api.invoke(checkTile, { body: option.spec });
      const tile = { id: newTileId(), spec, width: defaultWidth(spec) };
      if (this.target() === NEW) {
        const name = this.newName().trim() || spec.title;
        const d = await this.store.create(name, [tile]);
        if (!d) throw new Error(this.store.error() ?? 'The dashboard could not be made.');
        this.target.set(d.id);
        this.done.set({ id: d.id, title: d.title });
      } else {
        this.store.select(this.target());
        const ok = await this.store.addTile(tile);
        if (!ok) throw new Error(this.store.error() ?? 'The tile could not be saved.');
        const d = this.store.current()!;
        this.done.set({ id: d.id, title: d.title });
      }
    } catch (e) {
      this.error.set(
        e instanceof Error && e.message ? e.message : 'fbmcp-c did not accept this tile.',
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected outside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }
}
