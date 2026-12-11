// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

export interface VerdictSignal {
  id: string;
  on: boolean;
}

/** One sentence on how things are, toned, with the picked signals as chips to remove (capped). */
@Component({
  selector: 'app-verdict-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="verdict" [attr.data-tone]="tone()" role="status">
      <div class="v-main">
        <span class="v-dot"></span>
        <div>
          <strong>{{ headline() }}</strong>
          <p class="muted v-sub">{{ sub() }}</p>
        </div>
      </div>
      @if (signals().length) {
        <div class="v-signals" aria-label="Picked workflows">
          <span class="faint v-label">Showing</span>
          @for (s of shown(); track s.id) {
            <button
              type="button"
              class="sig-pill mono"
              [class.on]="s.on"
              [attr.aria-label]="s.on ? 'Remove ' + s.id : 'Add ' + s.id"
              (click)="pick.emit(s.id)"
            >
              {{ s.id }}
              @if (s.on) {
                <span class="x" aria-hidden="true">✕</span>
              }
            </button>
          }
          @if (hidden().length) {
            <span class="faint more" [title]="hiddenTitle()">+{{ hidden().length }} more</span>
          }
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .verdict {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
      padding: var(--sp-2) 0 var(--sp-1);
    }
    .v-main {
      display: flex;
      align-items: flex-start;
      gap: var(--sp-4);
    }
    .v-main strong {
      display: block;
      font-size: var(--fs-2xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
      line-height: 1.15;
      text-wrap: balance;
    }
    .v-dot {
      flex-shrink: 0;
      width: 12px;
      height: 12px;
      margin-top: 12px;
      border-radius: 50%;
      background: var(--fg-3);
      box-shadow: 0 0 0 5px color-mix(in srgb, var(--fg-3) 16%, transparent);
    }
    .verdict[data-tone='ok'] .v-dot {
      background: var(--ok);
      box-shadow: 0 0 0 5px color-mix(in srgb, var(--ok) 16%, transparent);
    }
    .verdict[data-tone='danger'] .v-dot {
      background: var(--danger);
      box-shadow: 0 0 0 5px color-mix(in srgb, var(--danger) 16%, transparent);
    }
    .verdict[data-tone='warn'] .v-dot {
      background: var(--warn);
      box-shadow: 0 0 0 5px color-mix(in srgb, var(--warn) 16%, transparent);
    }
    .v-sub {
      margin: var(--sp-2) 0 0;
      max-width: 72ch;
      font-size: var(--fs-md);
    }
    .v-signals {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      padding-left: 28px;
    }
    .v-label,
    .more {
      font-size: var(--fs-xs);
    }
    .sig-pill {
      padding: 4px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      font-size: var(--fs-2xs);
      color: var(--fg-2);
      cursor: pointer;
      transition:
        border-color var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }
    .sig-pill:hover {
      border-color: var(--line-strong);
      color: var(--fg);
    }
    .sig-pill.on {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--fg);
      border-color: var(--line-strong);
    }
    .x {
      font-size: 9px;
      color: var(--fg-3);
    }
    .sig-pill.on:hover .x {
      color: var(--fg);
    }
    @media (max-width: 640px) {
      .v-main strong {
        font-size: var(--fs-xl);
      }
      .v-signals {
        padding-left: 0;
      }
    }
  `,
})
export class VerdictBanner {
  readonly tone = input<'neutral' | 'ok' | 'warn' | 'danger'>('neutral');
  readonly headline = input.required<string>();
  readonly sub = input('');
  readonly signals = input<readonly VerdictSignal[]>([]);
  /** At most this many chips; the rest is counted as "+N more", so many workflows never take over the page. */
  readonly maxSignals = input(6);
  readonly pick = output<string>();

  protected readonly shown = computed(() => this.signals().slice(0, this.maxSignals()));
  protected readonly hidden = computed(() => this.signals().slice(this.maxSignals()));
  protected readonly hiddenTitle = computed(() =>
    this.hidden()
      .map((s) => s.id)
      .join(', '),
  );
}
