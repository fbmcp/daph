// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SupportDeskBloc } from './support-desk.bloc';
import { SupportHouseView } from './support-house';
import { moment } from './words';

/** Settings > Support desk, for the people of support. */
@Component({
  selector: 'app-support-desk',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SupportDeskBloc],
  imports: [SupportHouseView],
  template: `
    <div class="intro">
      <h2>Support desk</h2>
      <p class="muted">
        An owner makes a code under Settings, Help from support, and tells it to you. Then you can
        look at their houses until its time is over. You can change nothing, and the owner sees each
        house you look at.
      </p>
    </div>

    <form class="panel" (submit)="$event.preventDefault(); bloc.add({ type: 'codePressed' })">
      <label class="field">
        <span class="faint">Code from the owner</span>
        <input
          class="input"
          name="code"
          required
          autocomplete="off"
          spellcheck="false"
          maxlength="40"
          placeholder="XXXX-XXXX-XXXX"
          [value]="state().code"
          (input)="bloc.add({ type: 'codeTyped', code: $any($event.target).value })"
        />
      </label>
      <button type="submit" class="btn primary" [disabled]="state().busy || !state().code.trim()">
        Use the code
      </button>
    </form>

    @if (state().problem; as p) {
      <p class="error-box" role="alert">{{ p }}</p>
    }

    @if (bloc.visits.error()) {
      <div class="error-box">
        The list could not be loaded.
        <button type="button" class="btn small" (click)="bloc.visits.reload()">Try again</button>
      </div>
    } @else if (bloc.visits.hasValue()) {
      <section class="panel" aria-label="Houses you may look at">
        <table class="table">
          <thead>
            <tr>
              <th>House</th>
              <th>Until</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (v of bloc.visits.value(); track v.id) {
              @for (h of v.houses; track h.id) {
                <tr>
                  <td>{{ h.name }}</td>
                  <td>{{ time(v.endsAt) }}</td>
                  <td class="acts">
                    <button
                      type="button"
                      class="btn small"
                      [attr.aria-label]="'Look at ' + h.name"
                      [disabled]="state().busy"
                      (click)="bloc.add({ type: 'housePressed', visitId: v.id, houseId: h.id })"
                    >
                      Look
                    </button>
                  </td>
                </tr>
              }
            } @empty {
              <tr>
                <td colspan="3" class="muted">No owner lets you look at a house now.</td>
              </tr>
            }
          </tbody>
        </table>
      </section>
    } @else {
      <div class="skeleton" style="height: 80px"></div>
    }

    @if (state().house; as h) {
      <app-support-house [house]="h" (closed)="bloc.add({ type: 'houseClosed' })" />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .intro p {
      margin: 4px 0 0;
      max-width: 70ch;
    }
    p {
      margin: 0;
    }
    form {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-end;
      gap: 12px;
      padding: 16px;
    }
    .field {
      display: grid;
      gap: 4px;
      width: min(280px, 100%);
    }
    .acts {
      text-align: right;
    }
  `,
})
export class SupportDesk {
  protected readonly bloc = inject(SupportDeskBloc);
  protected readonly state = this.bloc.state;
  protected readonly time = moment;
}
