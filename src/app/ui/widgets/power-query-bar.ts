// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  input,
  output,
  signal,
} from '@angular/core';

/**
 * Pure presentational Power Query Bar with field autocomplete and optional AI NL-to-Query trigger.
 * Syncs bidirectionally with DrillContext via `value` input and `submitted` output.
 */
@Component({
  selector: 'app-power-query-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="pq-wrap">
      <form class="pq-form" (submit)="$event.preventDefault(); apply()">
        <span class="pq-prompt mono" aria-hidden="true">&gt;_</span>
        <input
          class="pq-input mono"
          type="text"
          autocomplete="off"
          spellcheck="false"
          [placeholder]="placeholder()"
          [value]="draft()"
          (input)="onInput($any($event.target).value)"
          (focus)="open.set(true)"
          (blur)="onBlur()"
          (keydown.escape)="open.set(false)"
        />
        @if (draft()) {
          <button type="button" class="btn ghost small" (click)="clear()">Clear</button>
        }
        @if (aiEnabled() && draft().trim()) {
          <button
            type="button"
            class="btn ghost small"
            title="Ask the assistant about this query"
            (click)="nlAsk.emit(draft().trim())"
          >
            ✦ Ask AI
          </button>
        }
        <button type="submit" class="btn small">Apply</button>
      </form>
      @if (open() && suggestions().length) {
        <div class="pq-menu" role="listbox" aria-label="Query suggestions">
          @for (s of suggestions(); track s) {
            <button
              type="button"
              role="option"
              class="pq-item mono"
              (mousedown)="$event.preventDefault(); pickSuggestion(s)"
            >
              {{ s }}
            </button>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .pq-wrap {
      position: relative;
      width: 100%;
    }
    .pq-form {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      padding: 4px 8px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--bg);
    }
    .pq-prompt {
      font-size: var(--fs-xs);
      color: var(--fg-3);
      user-select: none;
    }
    .pq-input {
      flex: 1 1 auto;
      border: none;
      outline: none;
      background: transparent;
      color: var(--fg);
      font-size: var(--fs-sm);
      min-width: 140px;
    }
    .pq-menu {
      position: absolute;
      left: 0;
      right: 0;
      top: calc(100% + 4px);
      z-index: 30;
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      padding: var(--sp-2);
      border: 1px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--bg);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.12);
    }
    .pq-item {
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--bg-2);
      color: var(--fg);
      font-size: var(--fs-xs);
      padding: 2px 10px;
      cursor: pointer;
    }
    .pq-item:hover {
      border-color: var(--accent);
    }
  `,
})
export class PowerQueryBar {
  readonly value = input('');
  readonly fields = input<readonly string[]>([]);
  readonly aiEnabled = input(false);
  readonly placeholder = input('Filter logs: source:term-04 level:error duration:>500 "timeout"');

  readonly submitted = output<string>();
  readonly nlAsk = output<string>();

  protected readonly draft = signal('');
  protected readonly open = signal(false);

  protected readonly suggestions = computed(() => {
    const raw = this.draft();
    const last = raw.split(/\s+/).at(-1) ?? '';
    const base = ['source:', 'workflow:', ...this.fields().map((f) => `${f}:`)];
    if (!last) return base.slice(0, 10);
    const low = last.toLowerCase();
    return base.filter((s) => s.toLowerCase().startsWith(low) && s !== last).slice(0, 10);
  });

  constructor() {
    effect(() => {
      this.draft.set(this.value());
    });
  }

  protected onInput(val: string): void {
    this.draft.set(val);
    this.open.set(true);
  }

  protected onBlur(): void {
    setTimeout(() => this.open.set(false), 120);
  }

  protected pickSuggestion(sug: string): void {
    const parts = this.draft().split(/\s+/);
    parts[parts.length - 1] = sug;
    this.draft.set(parts.join(' '));
  }

  protected apply(): void {
    this.open.set(false);
    this.submitted.emit(this.draft().trim());
  }

  protected clear(): void {
    this.draft.set('');
    this.open.set(false);
    this.submitted.emit('');
  }
}
