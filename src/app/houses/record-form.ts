// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { Draft, FieldSpec, PlaceOption } from './fields';
import { Fact } from './record-facts';
import { label } from './words';

/**
 * The form of a house, booking, tenancy, price, task or ledger entry, over the page. It holds nothing itself: the page's BLoC keeps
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
      @if (facts().length) {
        <dl class="facts">
          @for (f of facts(); track f.label) {
            <div>
              <dt class="faint">{{ f.label }}</dt>
              <dd>
                @if (f.href) {
                  <a [href]="f.href">{{ f.value }}</a>
                } @else {
                  {{ f.value }}
                }
              </dd>
            </div>
          }
        </dl>
      }
      @if (elsewhere(); as e) {
        <p class="elsewhere muted">
          {{ e.text }}
          @if (e.href) {
            <a [href]="e.href" target="_blank" rel="noopener noreferrer">{{ e.link }}</a>
          }
        </p>
      }
      <div class="grid">
        @for (f of shown(); track f.key) {
          @if (f.section) {
            <h3>{{ f.section }}</h3>
          }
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
                  @if (!f.options!.includes($any(draft()[f.key]))) {
                    <option [value]="draft()[f.key]" selected>
                      {{ f.names?.[$any(draft()[f.key])] ?? label($any(draft()[f.key])) }}
                    </option>
                  }
                  @for (o of f.options; track o) {
                    <option [value]="o" [selected]="draft()[f.key] === o">
                      {{ f.names?.[o] ?? label(o) }}
                    </option>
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
              @case ('place') {
                <span class="faint">{{ f.label }}</span>
                <input
                  class="input"
                  type="text"
                  autocomplete="off"
                  list="record-form-places"
                  [value]="draft()[f.key]"
                  (input)="changed.emit({ key: f.key, value: $any($event.target).value })"
                />
                <datalist id="record-form-places">
                  @for (p of places(); track p.id) {
                    <option [value]="p.label">{{ p.also.join(', ') }}</option>
                  }
                </datalist>
              }
              @default {
                <span class="faint">{{ f.label }}{{ f.required ? ' *' : '' }}</span>
                <input
                  class="input"
                  [type]="f.type"
                  [attr.min]="f.type === 'number' && !f.signed ? 0 : null"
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
    .facts {
      margin: 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: var(--sp-3) var(--sp-4);
    }
    .facts dt {
      font-size: var(--fs-xs);
    }
    .facts dd {
      margin: 0;
      overflow-wrap: anywhere;
      white-space: pre-line;
    }
    .elsewhere {
      margin: 0;
      font-size: var(--fs-sm);
    }
    h3 {
      grid-column: 1 / -1;
      margin: var(--sp-3) 0 0;
      font-size: var(--fs-md);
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
      height: auto;
      padding-block: 8px;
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
      .grid,
      .facts {
        grid-template-columns: 1fr;
      }
    }
  `,
})
export class RecordForm {
  readonly title = input.required<string>();
  readonly fields = input.required<readonly FieldSpec[]>();
  readonly draft = input.required<Draft>();
  /** What is shown but not changed here. */
  readonly facts = input<readonly Fact[]>([]);
  /** Where those are changed instead. */
  readonly elsewhere = input<{ text: string; link: string; href: string | null } | null>(null);
  /** The areas a `place` field offers. */
  readonly places = input<readonly PlaceOption[]>([]);
  readonly problem = input<string | null>(null);
  readonly saving = input(false);
  /** Shows a Delete button: the form edits a record that exists. */
  readonly deletable = input(false);

  readonly changed = output<{ key: string; value: string | boolean }>();
  readonly save = output<void>();
  readonly cancel = output<void>();
  readonly remove = output<void>();

  /**
   * Without a list of areas there is nothing to pick from; the draft keeps the area it has. A field that the draft
   * does not have is still being read.
   */
  protected readonly shown = computed(() =>
    this.fields().filter(
      (f) => (f.type !== 'place' || this.places().length > 0) && f.key in this.draft(),
    ),
  );

  protected readonly label = label;
}
