// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { Draft, FieldSpec, label } from './houses-model';

/**
 * The form of a house, booking, task or ledger entry, over the page. It holds nothing itself: the page's BLoC keeps
 * the draft, and this tells it each change. Escape or the backdrop cancels.
 */
@Component({
  selector: 'app-record-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'cancel.emit()' },
  template: `
    <div class="backdrop" (click)="cancel.emit()"></div>
    <form
      class="sheet panel"
      role="dialog"
      aria-modal="true"
      [attr.aria-label]="title()"
      (submit)="$event.preventDefault(); save.emit()"
    >
      <h2>{{ title() }}</h2>
      <div class="grid">
        @for (f of fields(); track f.key) {
          <label class="field" [class.wide]="f.wide" [class.check]="f.type === 'checkbox'">
            @switch (f.type) {
              @case ('checkbox') {
                <input
                  type="checkbox"
                  [checked]="draft()[f.key] === true"
                  (change)="changed.emit({ key: f.key, value: $any($event.target).checked })"
                />
                <span>{{ f.label }}</span>
              }
              @case ('select') {
                <span class="faint">{{ f.label }}</span>
                <select
                  class="input"
                  [value]="draft()[f.key]"
                  (change)="changed.emit({ key: f.key, value: $any($event.target).value })"
                >
                  @for (o of f.options; track o) {
                    <option [value]="o" [selected]="draft()[f.key] === o">{{ label(o) }}</option>
                  }
                </select>
              }
              @case ('textarea') {
                <span class="faint">{{ f.label }}</span>
                <textarea
                  class="input"
                  rows="3"
                  [value]="draft()[f.key]"
                  (input)="changed.emit({ key: f.key, value: $any($event.target).value })"
                ></textarea>
              }
              @default {
                <span class="faint">{{ f.label }}{{ f.required ? ' *' : '' }}</span>
                <input
                  class="input"
                  [type]="f.type"
                  [attr.min]="f.type === 'number' ? 0 : null"
                  [attr.step]="f.type === 'number' ? 'any' : null"
                  [value]="draft()[f.key]"
                  (input)="changed.emit({ key: f.key, value: $any($event.target).value })"
                />
              }
            }
            @if (f.hint) {
              <span class="hint faint">{{ f.hint }}</span>
            }
          </label>
        }
      </div>

      @if (problem(); as p) {
        <p class="problem" role="alert">{{ p }}</p>
      }

      <div class="actions">
        @if (deletable()) {
          <button type="button" class="btn ghost danger left" (click)="remove.emit()">
            Delete
          </button>
        }
        <button type="button" class="btn ghost" (click)="cancel.emit()">Cancel</button>
        <button type="submit" class="btn primary" [disabled]="saving()">
          {{ saving() ? 'Saving…' : 'Save' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 80;
      background: color-mix(in srgb, var(--bg) 60%, transparent);
      backdrop-filter: blur(2px);
    }
    .sheet {
      position: fixed;
      z-index: 81;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      width: min(640px, calc(100vw - 32px));
      max-height: calc(100vh - 48px);
      overflow: auto;
      padding: var(--sp-6);
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
      box-shadow: var(--shadow-lg, 0 20px 60px rgb(0 0 0 / 0.25));
    }
    h2 {
      margin: 0;
      font-size: var(--fs-xl);
    }
    .grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-3) var(--sp-4);
    }
    .field {
      display: grid;
      gap: 4px;
      align-content: start;
    }
    .field.wide {
      grid-column: 1 / -1;
    }
    .field.check {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .hint {
      font-size: var(--fs-xs);
    }
    textarea.input {
      resize: vertical;
      font: inherit;
    }
    .problem {
      margin: 0;
      color: var(--danger);
      font-size: var(--fs-sm);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--sp-2);
    }
    .actions .left {
      margin-right: auto;
    }
    .danger {
      color: var(--danger);
    }
    @media (max-width: 560px) {
      .grid {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class RecordForm {
  readonly title = input.required<string>();
  readonly fields = input.required<readonly FieldSpec[]>();
  readonly draft = input.required<Draft>();
  readonly problem = input<string | null>(null);
  readonly saving = input(false);
  /** Shows a Delete button: the form edits a record that exists. */
  readonly deletable = input(false);

  readonly changed = output<{ key: string; value: string | boolean }>();
  readonly save = output<void>();
  readonly cancel = output<void>();
  readonly remove = output<void>();

  protected readonly label = label;
}
