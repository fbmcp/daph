// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  OnChanges,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { NEW, PinBloc } from './pin.bloc';
import { newTileId, PinOption } from './spec';

/**
 * "Pin": keeps what Explore shows as a tile on a dashboard. The user picks
 * one of the view's options and a dashboard, or starts a new one. fbmcp-c checks the tile first, like
 * the assistant's tiles.
 */
@Component({
  selector: 'app-pin',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PinBloc],
  imports: [RouterLink],
  host: {
    '(document:click)': 'outside($event)',
    '(document:keydown.escape)': 'close()',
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
              <input
                type="radio"
                name="pin-what"
                [checked]="pick() === i"
                (change)="pickOption(i)"
              />
              <span>
                {{ o.label }}
                <span class="faint mono small">{{ o.spec.title }}</span>
              </span>
            </label>
          }
        </fieldset>
        <label class="field">
          <span class="faint">Dashboard</span>
          <select class="input" (change)="pickTarget($any($event.target).value)">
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
            (input)="typeName($any($event.target).value)"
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
          <button class="btn ghost small" (click)="close()">Close</button>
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
      font-weight: var(--fw-medium);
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
      font-size: var(--fs-xs);
    }
    .choice {
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: var(--fs-sm);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-sm);
    }
    .error {
      color: var(--danger);
    }
    .ok b {
      font-weight: var(--fw-medium);
    }
  `,
})
export class Pin implements OnChanges {
  private readonly bloc = inject(PinBloc);
  private readonly host = inject(ElementRef<HTMLElement>);

  /** What the current view can become. */
  readonly options = input.required<PinOption[]>();

  protected readonly NEW = NEW;
  protected readonly open = computed(() => this.bloc.state().open);
  protected readonly pick = computed(() => this.bloc.state().pick);
  protected readonly target = computed(() => this.bloc.state().target);
  protected readonly newName = computed(() => this.bloc.state().newName);
  protected readonly busy = computed(() => this.bloc.state().busy);
  protected readonly error = computed(() => this.bloc.state().error);
  protected readonly done = computed(() => this.bloc.state().done);
  protected readonly ownLists = this.bloc.ownLists;

  ngOnChanges(): void {
    this.bloc.add({ type: 'inputsChanged', options: this.options() });
  }

  protected toggle(): void {
    this.bloc.add({ type: 'buttonPressed' });
  }

  protected close(): void {
    this.bloc.add({ type: 'closed' });
  }

  protected pickOption(index: number): void {
    this.bloc.add({ type: 'optionPicked', index });
  }

  protected pickTarget(target: string): void {
    this.bloc.add({ type: 'targetPicked', target });
  }

  protected typeName(name: string): void {
    this.bloc.add({ type: 'nameTyped', name });
  }

  protected pin(): void {
    this.bloc.add({ type: 'pinPressed', tileId: newTileId() });
  }

  protected outside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.close();
  }
}
