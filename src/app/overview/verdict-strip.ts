// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FilterState } from '../filters/filter-state';
import { BASELINE_DAYS, Comparison } from './attention';

export interface OlderNotice {
  label: string;
  from: string;
  to: string;
}

export interface EventsSummary {
  last24h: number;
  compare: Comparison | null;
}

const compactFormat = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/**
 * Overview's top verdict strip: one sentence ("2 of 5 workflows need a look") plus a slim system
 * row (events in 24h, agents online, failed runs, data freshness).
 */
@Component({
  selector: 'app-verdict-strip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section class="summary" aria-label="System status">
      @if (hasEntries()) {
        <div class="verdict" [attr.data-tone]="verdictTone()" aria-live="polite">
          <span class="verdict-icon" aria-hidden="true">
            @switch (verdictTone()) {
              @case ('bad') {
                <svg viewBox="0 0 20 20"><path d="M10 6v5M10 14h.01" /></svg>
              }
              @case ('idle') {
                <svg viewBox="0 0 20 20"><path d="M10 6v4l3 2" /></svg>
              }
              @default {
                <svg viewBox="0 0 20 20"><path d="m6 10.5 2.5 2.5L14 7.5" /></svg>
              }
            }
          </span>
          <div class="verdict-text">
            @if (older(); as o) {
              <p class="verdict-title">No data in the last {{ BASELINE_DAYS + 1 }} days</p>
              <p class="verdict-sub">
                The newest data is from {{ o.label }}.
                <a routerLink="/explore" [queryParams]="filters.link({ from: o.from, to: o.to })"
                  >Explore the 7 days up to {{ o.label }} ›</a
                >
              </p>
            } @else {
              <p class="verdict-title">{{ lead() }}</p>
            }
          </div>
        </div>
      } @else if (loading()) {
        <div class="skeleton verdict-skel"></div>
      }

      <div class="chips">
        @if (!onlyDatasets()) {
          <a
            class="chip"
            routerLink="/explore"
            [queryParams]="filters.link({ range: '24h' })"
            title="Every workflow's events in {{ windowName() }}"
          >
            <span class="chip-label">Events</span>
            @if (totals(); as t) {
              <b class="data">{{ compactFmt(t.last24h) }}</b>
              @if (t.compare; as c) {
                <span
                  class="change"
                  [class.up]="c.tone === 'up'"
                  [class.down]="c.tone === 'down'"
                  [title]="c.title"
                  >{{ c.label === 'new' ? 'new' : c.label + ' usual' }}</span
                >
              }
            } @else {
              <span class="skeleton chip-skel"></span>
            }
          </a>
        }
        <a class="chip" routerLink="/settings/agents" [title]="offlineText()">
          <span class="dot" [attr.data-tone]="agentTone()"></span>
          <span class="chip-label">Agents</span>
          @if (agentCounts(); as a) {
            <b class="data"
              >{{ a.online }}<span class="of">/{{ a.enabled }}</span></b
            >
            @if (a.online < a.enabled) {
              <span class="bad">{{ offlineShort() }}</span>
            }
          } @else {
            <span class="skeleton chip-skel"></span>
          }
        </a>
        <a class="chip" routerLink="/settings/runs">
          <span class="dot" [attr.data-tone]="runCounts()?.failed ? 'bad' : 'ok'"></span>
          <span class="chip-label">Failed runs</span>
          @if (runCounts(); as r) {
            <b class="data" [class.bad]="r.failed > 0">{{ r.failed }}</b>
            <span class="faint" title="Runs that finished in the last 24 hours"
              >of {{ r.finished }}</span
            >
          } @else {
            <span class="skeleton chip-skel"></span>
          }
        </a>
        @if (!onlyDatasets()) {
          <span class="chip" [title]="'The newest event the server has: ' + (newest() ?? 'none')">
            <span
              class="dot"
              [class.pulse]="hasCards() && !stale()"
              [attr.data-tone]="stale() ? 'warn' : 'ok'"
            ></span>
            <span class="chip-label">Newest data</span>
            <b [class.warn]="stale()">{{ newestAgo() }}</b>
          </span>
        }
      </div>
    </section>
  `,
  styles: `
    :host {
      display: block;
    }
    .summary {
      margin-bottom: 28px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-card);
      overflow: hidden;
    }
    .verdict {
      display: flex;
      align-items: center;
      gap: 14px;
      padding: 14px 18px;
      border-bottom: 1px solid var(--line);
      --tone: var(--ok);
    }
    .verdict[data-tone='bad'] {
      --tone: var(--danger);
      background: color-mix(in srgb, var(--danger) 5%, var(--surface));
      border-bottom-color: color-mix(in srgb, var(--danger) 20%, var(--line));
    }
    .verdict[data-tone='idle'] {
      --tone: var(--fg-3);
    }
    .verdict-icon {
      display: grid;
      place-items: center;
      flex: none;
      width: 30px;
      height: 30px;
      border-radius: 50%;
      background: color-mix(in srgb, var(--tone) 14%, transparent);
      color: var(--tone);
    }
    .verdict-icon svg {
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    .verdict-text {
      flex: 1;
      min-width: 0;
    }
    .verdict-title {
      margin: 0;
      font-size: 16px;
      font-weight: 500;
      color: var(--fg);
    }
    .verdict-sub {
      margin: 2px 0 0;
      font-size: 13px;
      color: var(--fg-2);
    }
    .verdict-skel {
      height: 58px;
      border-radius: 0;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px 22px;
      padding: 10px 18px;
    }
    .chip {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
      font-size: 13px;
      color: var(--fg);
      text-decoration: none;
    }
    a.chip:hover .chip-label {
      color: var(--fg);
      text-decoration: underline;
    }
    .chip-label {
      color: var(--fg-2);
    }
    .chip .of {
      color: var(--fg-3);
    }
    .chip .bad,
    .chip b.bad {
      color: var(--danger);
    }
    .chip b.warn {
      color: var(--warn);
    }
    .chip-skel {
      width: 40px;
      height: 14px;
    }
    .change {
      font-size: 12px;
      padding: 1px 8px;
      border-radius: 999px;
      background: var(--hover);
      color: var(--fg-2);
      white-space: nowrap;
    }
    .change.up {
      background: color-mix(in srgb, var(--danger) 10%, transparent);
      color: var(--danger);
    }
    .change.down {
      background: color-mix(in srgb, var(--ok) 10%, transparent);
      color: var(--ok);
    }
    .dot {
      display: inline-block;
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .dot[data-tone='ok'] {
      background: var(--ok);
    }
    .dot[data-tone='bad'] {
      background: var(--danger);
    }
    .dot[data-tone='warn'] {
      background: var(--warn);
    }
    .dot.pulse {
      animation: pulse 2s var(--ease) infinite;
    }
    @keyframes pulse {
      0% {
        box-shadow: 0 0 0 0 color-mix(in srgb, var(--ok) 50%, transparent);
      }
      100% {
        box-shadow: 0 0 0 7px transparent;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      .dot.pulse {
        animation: none;
      }
    }
  `,
})
export class VerdictStrip {
  protected readonly filters = inject(FilterState);
  protected readonly BASELINE_DAYS = BASELINE_DAYS;

  readonly hasEntries = input(false);
  readonly loading = input(false);
  readonly verdictTone = input<'ok' | 'bad' | 'idle'>('ok');
  readonly older = input<OlderNotice | null>(null);
  readonly lead = input('');
  readonly onlyDatasets = input(false);
  readonly windowName = input('the last 24 hours');
  readonly totals = input<EventsSummary | null>(null);
  readonly agentCounts = input<{ online: number; enabled: number } | null>(null);
  readonly agentTone = input<'ok' | 'bad' | 'warn' | 'idle'>('ok');
  readonly offlineText = input('');
  readonly offlineShort = input('');
  readonly runCounts = input<{ failed: number; finished: number } | null>(null);
  readonly hasCards = input(false);
  readonly stale = input(false);
  readonly newest = input<string | null>(null);
  readonly newestAgo = input('—');

  protected compactFmt(n: number): string {
    return compactFormat.format(n);
  }
}
