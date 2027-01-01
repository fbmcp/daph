// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import type { HouseRole } from '../data/models/team';
import { AccessDraft, PeopleEvent } from './people.bloc';

export const ROLES: readonly { id: HouseRole; name: string; text: string }[] = [
  {
    id: 'cleaner',
    name: 'Cleaner',
    text: 'Sees the address and the days to clean, and nothing about guests. Marks cleanings done and reports problems.',
  },
  {
    id: 'coordinator',
    name: 'Coordinator',
    text: 'Also sees who stays and when, and works on tasks. Changes no bookings, prices or money.',
  },
];

/** Who may see what: for an invitation the same at all its houses, and later house by house. */
@Component({
  selector: 'app-access-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="panel" (submit)="$event.preventDefault(); changed.emit({ type: 'savePressed' })">
      <h3>{{ draft().id ? draft().name || draft().email : 'Invite someone' }}</h3>
      <div class="two">
        @if (!draft().id) {
          <label class="field">
            <span class="faint">Email address</span>
            <input
              class="input"
              type="email"
              name="email"
              autocomplete="off"
              maxlength="254"
              [value]="draft().email"
              (input)="changed.emit({ type: 'emailTyped', email: $any($event.target).value })"
            />
          </label>
        }
        <label class="field">
          <span class="faint">What you call them (optional)</span>
          <input
            class="input"
            name="name"
            autocomplete="off"
            maxlength="100"
            [value]="draft().name"
            (input)="changed.emit({ type: 'nameTyped', name: $any($event.target).value })"
          />
        </label>
      </div>

      @if (!draft().id) {
        <fieldset>
          <legend>What they do</legend>
          @for (r of roles; track r.id) {
            <label class="check">
              <input
                type="radio"
                name="role"
                [value]="r.id"
                [checked]="draft().usual.role === r.id"
                (change)="changed.emit({ type: 'usualRolePicked', role: r.id })"
              />
              <span
                ><strong>{{ r.name }}</strong
                >&ngsp;<span class="muted">{{ r.text }}</span></span
              >
            </label>
          }
        </fieldset>
        <fieldset>
          <legend>They may also see</legend>
          @if (draft().usual.role === 'coordinator') {
            <label class="check">
              <input
                type="checkbox"
                name="contacts"
                [checked]="draft().usual.seesContacts"
                (change)="changed.emit({ type: 'usualRightToggled', right: 'seesContacts' })"
              />
              <span>Phone and email of guests and tenants</span>
            </label>
          }
          <label class="check">
            <input
              type="checkbox"
              name="codes"
              [checked]="draft().usual.seesCodes"
              (change)="changed.emit({ type: 'usualRightToggled', right: 'seesCodes' })"
            />
            <span>Codes of doors and lockers. You see each time they look.</span>
          </label>
        </fieldset>
        <fieldset>
          <legend>At these houses</legend>
          <div class="houses">
            @for (h of houses(); track h.id) {
              <label class="check">
                <input
                  type="checkbox"
                  name="house"
                  [checked]="draft().houses.has(h.id)"
                  (change)="changed.emit({ type: 'houseToggled', houseId: h.id })"
                />
                <span>{{ h.name }}</span>
              </label>
            }
          </div>
        </fieldset>
      } @else {
        <div class="wide">
          <table class="table">
            <thead>
              <tr>
                <th>House</th>
                <th>What they do</th>
                <th>Contacts of guests</th>
                <th>Codes</th>
              </tr>
            </thead>
            <tbody>
              @for (h of houses(); track h.id) {
                <tr>
                  <td>{{ h.name }}</td>
                  <td>
                    <select
                      class="input"
                      [attr.aria-label]="'What they do at ' + h.name"
                      (change)="
                        changed.emit({
                          type: 'rolePicked',
                          houseId: h.id,
                          role: $any($event.target).value || null,
                        })
                      "
                    >
                      <option value="" [selected]="!draft().houses.has(h.id)">Nothing</option>
                      @for (r of roles; track r.id) {
                        <option [value]="r.id" [selected]="draft().houses.get(h.id)?.role === r.id">
                          {{ r.name }}
                        </option>
                      }
                    </select>
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      [attr.aria-label]="'Sees contacts of guests at ' + h.name"
                      [disabled]="draft().houses.get(h.id)?.role !== 'coordinator'"
                      [checked]="!!draft().houses.get(h.id)?.seesContacts"
                      (change)="
                        changed.emit({
                          type: 'rightToggled',
                          houseId: h.id,
                          right: 'seesContacts',
                        })
                      "
                    />
                  </td>
                  <td>
                    <input
                      type="checkbox"
                      [attr.aria-label]="'Sees the codes of ' + h.name"
                      [disabled]="!draft().houses.has(h.id)"
                      [checked]="!!draft().houses.get(h.id)?.seesCodes"
                      (change)="
                        changed.emit({ type: 'rightToggled', houseId: h.id, right: 'seesCodes' })
                      "
                    />
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }

      @if (problem(); as p) {
        <p class="error-box" role="alert">{{ p }}</p>
      }
      <div class="actions">
        <button type="submit" class="btn primary" [disabled]="saving()">
          {{ saving() ? 'One moment…' : draft().id ? 'Save' : 'Send the invitation' }}
        </button>
        <button type="button" class="btn ghost" (click)="changed.emit({ type: 'closed' })">
          Cancel
        </button>
      </div>
    </form>
  `,
  styles: `
    form {
      display: grid;
      gap: var(--sp-4);
      padding: 16px;
    }
    h3,
    p {
      margin: 0;
    }
    .two {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
      gap: var(--sp-3);
    }
    .field {
      display: grid;
      gap: 4px;
    }
    fieldset {
      display: grid;
      gap: var(--sp-2);
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      margin-bottom: var(--sp-2);
      padding: 0;
      font-weight: var(--fw-medium);
    }
    .check {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }
    .check input {
      flex: none;
      margin-top: 4px;
    }
    .houses {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(200px, 100%), 1fr));
      gap: var(--sp-2);
      max-height: 260px;
      overflow-y: auto;
    }
    .wide {
      max-height: 420px;
      overflow: auto;
    }
    .actions {
      display: flex;
      gap: 8px;
    }
  `,
})
export class AccessForm {
  readonly draft = input.required<AccessDraft>();
  readonly houses = input.required<readonly { id: string; name: string }[]>();
  readonly saving = input(false);
  readonly problem = input<string | null>(null);
  readonly changed = output<PeopleEvent>();

  protected readonly roles = ROLES;
}
