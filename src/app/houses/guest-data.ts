// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
} from '@angular/core';
import { GuestDataBloc } from './guest-data.bloc';

/** Under a stay: a copy of everything kept about the person, and its deletion. */
@Component({
  selector: 'app-guest-data',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [GuestDataBloc],
  template: `
    <details>
      <summary>Personal data of this {{ who() }}</summary>
      @if (state().asking) {
        <p>
          Delete what is kept about this {{ who() }}? It goes out of all their stays: name, contact
          details, notes, messages and what they wrote in reviews. The nights and the money stay.
          This cannot be undone.
        </p>
        <p class="muted">
          Anything you wrote about them elsewhere, such as in a task, stays until you delete it
          there. Platforms keep their own copy.
        </p>
        <div class="actions">
          <button
            type="button"
            class="btn small"
            [disabled]="!!state().busy"
            (click)="bloc.add({ type: 'keepPressed' })"
          >
            Keep it
          </button>
          <button
            type="button"
            class="btn small bad"
            [disabled]="!!state().busy"
            (click)="bloc.add({ type: 'deleteConfirmed' })"
          >
            {{ state().busy ? 'Deleting…' : 'Delete for good' }}
          </button>
        </div>
      } @else {
        <p class="muted">
          If they ask what you keep about them, give them a copy. Make sure first that it is them.
        </p>
        <div class="actions">
          <button
            type="button"
            class="btn small"
            [disabled]="!!state().busy"
            (click)="bloc.add({ type: 'copyPressed', as: 'person' })"
          >
            {{ state().busy ? 'Making the copy…' : 'Download a copy' }}
          </button>
          <button
            type="button"
            class="btn ghost small"
            [disabled]="!!state().busy"
            (click)="bloc.add({ type: 'copyPressed', as: 'programs' })"
          >
            Copy for other programs
          </button>
          <button
            type="button"
            class="btn ghost small bad"
            [disabled]="!!state().busy"
            (click)="bloc.add({ type: 'deletePressed' })"
          >
            Delete this {{ who() }}
          </button>
        </div>
      }
      @if (state().problem; as p) {
        <p class="bad" role="alert">{{ p }}</p>
      }
    </details>
  `,
  styles: `
    details {
      font-size: var(--fs-sm);
    }
    summary {
      cursor: pointer;
      color: var(--fg-2);
    }
    p {
      margin: var(--sp-2) 0;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-2);
    }
    .bad {
      color: var(--danger);
    }
  `,
})
export class GuestData {
  protected readonly bloc = inject(GuestDataBloc);
  protected readonly state = this.bloc.state;

  readonly kind = input.required<'booking' | 'tenancy'>();
  readonly houseId = input.required<string>();
  readonly stayId = input.required<string>();
  /** What is kept about the person is gone. */
  readonly deleted = output<void>();

  protected readonly who = computed(() => (this.kind() === 'tenancy' ? 'tenant' : 'guest'));

  constructor() {
    effect(() =>
      this.bloc.add({
        type: 'opened',
        stay: { kind: this.kind(), houseId: this.houseId(), id: this.stayId() },
      }),
    );
    effect(() => {
      if (this.state().deleted) this.deleted.emit();
    });
  }
}
