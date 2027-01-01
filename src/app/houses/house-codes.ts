// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input, OnChanges } from '@angular/core';
import { RouterLink } from '@angular/router';
import { HouseCodesBloc } from './house-codes.bloc';
import { RecordForm } from './record-form';

/** The codes of a house's doors and lockers. Who helps gets them only when the owner allows it, and each look is noted. */
@Component({
  selector: 'app-house-codes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HouseCodesBloc],
  imports: [RecordForm, RouterLink],
  template: `
    <section class="block" aria-label="Codes">
      <div class="block-head">
        <div>
          <span class="eyebrow">Codes</span>
          <h2>Doors and lockers</h2>
          <p class="sub faint">
            Only you see them, and the people you allow it in
            <a routerLink="/settings/people">People and access</a>. Guests are not told.
          </p>
        </div>
        @if (bloc.codes.hasValue()) {
          <button
            type="button"
            class="btn small"
            (click)="bloc.add({ type: 'editPressed', code: null })"
          >
            + Add a code
          </button>
        }
      </div>
      <div class="surface">
        @if (bloc.state().problem; as p) {
          <p class="bad" role="alert">{{ p }}</p>
        }
        @if (bloc.codes.error()) {
          <p class="muted" role="alert">
            The codes could not be loaded.
            <button type="button" class="btn small" (click)="bloc.add({ type: 'retryPressed' })">
              Try again
            </button>
          </p>
        } @else if (bloc.codes.hasValue()) {
          <ul>
            @for (c of bloc.codes.value(); track c.id) {
              <li>
                <span>{{ c.label }}</span>
                <span class="data">{{ bloc.state().shown === c.id ? c.code : '••••' }}</span>
                <span class="acts">
                  <button
                    type="button"
                    class="btn ghost small"
                    [attr.aria-label]="
                      (bloc.state().shown === c.id ? 'Hide the code: ' : 'Show the code: ') +
                      c.label
                    "
                    (click)="bloc.add({ type: 'shownToggled', id: c.id })"
                  >
                    {{ bloc.state().shown === c.id ? 'Hide' : 'Show' }}
                  </button>
                  <button
                    type="button"
                    class="btn ghost small"
                    [attr.aria-label]="'Edit: ' + c.label"
                    (click)="bloc.add({ type: 'editPressed', code: c })"
                  >
                    Edit
                  </button>
                </span>
              </li>
            } @empty {
              <li class="muted">No codes yet.</li>
            }
          </ul>
        } @else {
          <div class="skeleton" style="height: 48px"></div>
        }
      </div>
    </section>

    @if (bloc.state().editor; as ed) {
      <app-record-form
        [title]="ed.id ? 'Edit the code' : 'Add a code'"
        [fields]="bloc.fields"
        [draft]="ed.draft"
        [problem]="ed.problem"
        [saving]="ed.saving"
        [deletable]="!!ed.id"
        (changed)="bloc.add({ type: 'fieldChanged', key: $event.key, value: $event.value })"
        (save)="bloc.add({ type: 'savePressed' })"
        (cancel)="bloc.add({ type: 'editorClosed' })"
        (remove)="remove(ed.id!)"
      />
    }
  `,
  styles: `
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
      gap: var(--sp-4);
      padding: var(--sp-2) 0;
    }
    li + li {
      border-top: 1px solid var(--line);
    }
    .data {
      overflow-wrap: anywhere;
    }
    .acts {
      display: flex;
      gap: 6px;
    }
    p {
      margin: 0;
    }
    .bad {
      color: var(--danger);
    }
  `,
})
export class HouseCodes implements OnChanges {
  protected readonly bloc = inject(HouseCodesBloc);
  readonly houseId = input.required<string>();

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', houseId: this.houseId() });
  }

  protected remove(id: string): void {
    if (confirm('Delete this code? This cannot be undone.'))
      this.bloc.add({ type: 'deletePressed', id });
  }
}
