// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  effect,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';
import { ConfirmDialogBloc } from './confirm-dialog.bloc';

/** Asks an admin to prove again who they are, before a change to the installation. */
@Component({
  selector: 'app-confirm-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ConfirmDialogBloc],
  template: `
    <dialog #dlg aria-labelledby="confirm-title" (close)="closed()">
      <h1 id="confirm-title">Is it still you?</h1>
      <p>
        You signed in more than 15 minutes ago. Before this change, please sign in again. What you
        have entered stays here.
      </p>
      @switch (bloc.state().step) {
        @case ('open') {
          <p class="muted" role="status">
            Sign in in the small window. This one goes on by itself.
          </p>
        }
        @case ('blocked') {
          <p class="error-box" role="alert">
            Your browser did not open the window. Allow pop-ups for this page and press the button
            again.
          </p>
        }
        @case ('failed') {
          <p class="error-box" role="alert">The sign-in does not answer. Try again in a moment.</p>
        }
      }
      <div class="actions">
        <button type="button" class="btn" (click)="dlg.close()">Cancel</button>
        <button type="button" class="btn primary" (click)="bloc.add({ type: 'goPressed' })">
          Sign in again
        </button>
      </div>
    </dialog>
  `,
  styles: `
    dialog {
      width: min(440px, calc(100vw - 32px));
      margin: auto;
      padding: 24px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-lg);
      background: var(--surface);
      color: var(--fg);
      box-shadow: var(--shadow-pop);
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 0.45);
    }
    h1 {
      margin: 0 0 8px;
      font-size: 1.2rem;
    }
    p {
      margin: 0 0 16px;
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
  `,
})
export class ConfirmDialog {
  protected readonly bloc = inject(ConfirmDialogBloc);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.bloc.asking() === dialog.open) return;
      if (dialog.open) dialog.close();
      else {
        this.bloc.add({ type: 'opened' });
        dialog.showModal();
      }
    });
  }

  /** Also after the answer came, when nobody waits any more. */
  protected closed(): void {
    if (this.bloc.asking()) this.bloc.add({ type: 'closed' });
  }
}
